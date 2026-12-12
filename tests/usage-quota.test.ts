import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { invoiceUsageMonth } from '../services/speechPlan.ts';
import { sqliteUsage } from '../services/usageSqlite.ts';
import { runPaidSpeech, speechUsage, wavFrameCount, type UsageDB } from '../services/usageQuota.ts';

function pcmWav(samples: number): Buffer {
  const b = Buffer.alloc(samples * 2 + 44);
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16_000, 24); b.writeUInt32LE(32_000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(samples * 2, 40);
  return b;
}

test('quota uses calendar month boundaries in Amsterdam', () => {
  assert.equal(invoiceUsageMonth(Date.parse('2026-04-30T21:59:59Z')), '2026-04');
  assert.equal(invoiceUsageMonth(Date.parse('2026-04-30T22:00:00Z')), '2026-05');
});

test('audio duration comes from the exact PCM payload and proven sample rate', () => {
  const wav = pcmWav(16_001);
  assert.equal(wavFrameCount(wav.toString('base64')), 16_001);
  const invalidSampleRate = Buffer.from(wav);
  invalidSampleRate.writeUInt32LE(8000, 24);
  const falseSize = Buffer.from(wav);
  falseSize.writeUInt32LE(2, 40);
  assert.equal(wavFrameCount(invalidSampleRate.toString('base64')), null);
  assert.equal(wavFrameCount(falseSize.toString('base64')), null);
  assert.equal(wavFrameCount(wav.subarray(0, -2).toString('base64')), null);
  assert.equal(wavFrameCount(pcmWav(3_840_001).toString('base64')), null);
});

test('transactional reservations cap concurrent generations and isolate customer usage', async () => {
  const db = sqliteUsage(':memory:');
  let providerCalls = 0;
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const run = async () => { providerCalls++; await wait; return new Response('generated'); };
  const submit = (uid = 'concurrent-user') => runPaidSpeech({
    db, uid, path:'/api/tts/single', requestId: randomUUID(), body:{ text: 'Audio test' }, run,
  });
  const requests = Array.from({length: 80}, () => submit());
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(providerCalls, 60);
  assert.equal((await (await speechUsage(db, 'concurrent-user')).json()).generationsLeft, 0);
  assert.equal((await (await speechUsage(db, 'different-user')).json()).generationsLeft, 60);
  release();
  const statuses = (await Promise.all(requests)).map(r => r.status);
  assert.equal(statuses.filter(x => x === 200).length, 60);
  assert.equal(statuses.filter(x => x === 429).length, 20);
  assert.equal((await submit('different-user')).status, 200);
});

test('idempotency, refund and fail-closed on missing or failing database', async () => {
  const db = sqliteUsage(':memory:');
  const requestId = randomUUID();
  let called = 0;
  const request = {
    db, uid: 'customer', path: '/api/tts/single', requestId, body: { text: 'Refund test' },
    run: async () => { called++; return new Response('quota vendor failure', { status: 502 }); },
  };
  const statuses = (await Promise.all([runPaidSpeech(request), runPaidSpeech(request)])).map(r => r.status).sort();
  assert.deepEqual(statuses, [409, 502]);
  assert.equal(called, 1);
  assert.equal((await (await speechUsage(db, 'customer')).json()).generationsLeft, 60);
  const failedDb: UsageDB = { prepare() { throw new Error('D1 unavailable.'); } };
  assert.equal((await runPaidSpeech({ ...request, db: undefined })).status, 503);
  assert.equal((await runPaidSpeech({ ...request, db: failedDb })).status, 503);
  assert.equal(called, 1);
});

test('verified transcript jobs deduct time, independent of generations', async () => {
  const db = sqliteUsage(':memory:');
  let called = 0;
  const submit = (base64Data: string) => runPaidSpeech({
    db, uid: 'transcriber', path: '/api/transcribe', requestId: randomUUID(),
    body: { mimeType: 'audio/wav', base64Data, durationSeconds: 1 },
    run: async () => { called++; return Response.json({ text: 'Transcript' }); },
  });
  const base64 = pcmWav(3_840_000).toString('base64');
  const jobs = await Promise.all(Array.from({ length: 31 }, () => submit(base64)));
  assert.equal(called, 30);
  assert.equal(jobs.filter(r => r.status === 200).length, 30);
  assert.equal(jobs.filter(r => r.status === 429).length, 1);
  const balance = await (await speechUsage(db, 'transcriber')).json();
  assert.equal(balance.transcriptSecondsLeft, 0);
  assert.equal(balance.generationsLeft, 60);
});
