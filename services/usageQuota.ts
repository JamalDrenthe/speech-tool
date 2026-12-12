import { invoiceUsageMonth, maxTranscriptSeconds, startPlan, transcriptSampleRate } from './speechPlan.ts';

type SQLValue = string | number;
export interface UsageStatement {
  bind(...args: SQLValue[]): UsageStatement;
  run(): Promise<{ meta: { changes: number } }>;
  first<T>(): Promise<T | null>;
}
export interface UsageDB {
  prepare(sql: string): UsageStatement;
}

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const maxFrameCount = maxTranscriptSeconds * transcriptSampleRate;
const maxTranscriptEncodedLength = Math.ceil((maxFrameCount * 2 + 44) / 3) * 4;
export const maxPaidRequestBytes = maxTranscriptEncodedLength + 8192;

export function wavFrameCount(value: unknown): number | null {
  if (
    typeof value !== 'string' || value.length < 64 || value.length > maxTranscriptEncodedLength ||
    value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  ) return null;
  try {
    const header = Uint8Array.from(atob(value.slice(0, 60)), char => char.charCodeAt(0));
    const view = new DataView(header.buffer);
    const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
    const byteCount = value.length * 3 / 4 - padding;
    const audioBytes = byteCount - 44;
    if (
      byteCount < 46 || audioBytes % 2 !== 0 ||
      view.getUint32(0, true) !== 0x46464952 || view.getUint32(4, true) !== byteCount - 8 ||
      view.getUint32(8, true) !== 0x45564157 || view.getUint32(12, true) !== 0x20746d66 ||
      view.getUint32(16, true) !== 16 || view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1 ||
      view.getUint32(24, true) !== transcriptSampleRate || view.getUint32(28, true) !== transcriptSampleRate * 2 ||
      view.getUint16(32, true) !== 2 || view.getUint16(34, true) !== 16 ||
      view.getUint32(36, true) !== 0x61746164 || view.getUint32(40, true) !== audioBytes
    ) return null;
    const frames = audioBytes / 2;
    return frames <= maxFrameCount ? frames : null;
  } catch { return null; }
}

const limitByKind = {
  generation: startPlan.generations,
  transcription: startPlan.transcriptMinutes * 60 * transcriptSampleRate,
} as const;
type Kind = keyof typeof limitByKind;
const monthTotal = `SELECT COALESCE(SUM(amount), 0) as total
FROM speechos_usage_jobs WHERE uid = ? AND month = ? AND kind = ? AND state IN ('reserved', 'used')`;
const reserveSql = `INSERT INTO speechos_usage_jobs (uid, request_id, month, kind, amount, state, started_at)
SELECT ?, ?, ?, ?, ?, 'reserved', ?
WHERE ? <= ? - (${monthTotal})
ON CONFLICT(uid, request_id) DO NOTHING`;
const settleSql = `UPDATE speechos_usage_jobs SET state = ?, settled_at = ?
WHERE uid = ? AND request_id = ? AND state = 'reserved'`;

function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

export async function speechUsage(db: UsageDB | undefined, uid: string): Promise<Response> {
  if (!db) return jsonError(503, 'Verbruiksmeting is nog niet beschikbaar.');
  const month = invoiceUsageMonth();
  try {
    const [generation, transcription] = await Promise.all([
      db.prepare(monthTotal).bind(uid, month, 'generation').first<{total: number}>(),
      db.prepare(monthTotal).bind(uid, month, 'transcription').first<{total: number}>(),
    ]);
    return Response.json({
      month,
      generationsLeft: Math.max(0, limitByKind.generation - (generation?.total ?? 0)),
      transcriptSecondsLeft: Math.floor(Math.max(0, limitByKind.transcription - (transcription?.total ?? 0)) / transcriptSampleRate),
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return jsonError(503, 'Verbruiksmeting is niet beschikbaar. Probeer het later opnieuw.'); }
}

export async function runPaidSpeech(options: {
  db: UsageDB | undefined;
  uid: string;
  requestId: string | null | undefined;
  path: string;
  body: unknown;
  run(): Promise<Response>;
}): Promise<Response> {
  const { db, uid, path, body, run } = options;
  const requestId = options.requestId?.toLowerCase();
  if (!db) return jsonError(503, 'Verbruiksmeting is niet beschikbaar. Er is niets gegenereerd.');
  if (!requestId || !UUID.test(requestId)) return jsonError(400, 'Ongeldige aanvraagcode.');
  if (!body || typeof body !== 'object' || Array.isArray(body)) return jsonError(400, 'Ongeldige aanvraag.');
  const payload = body as Record<string, unknown>;
  let kind: Kind;
  let amount: number;
  if (path === '/api/transcribe') {
    kind = 'transcription';
    const frames = payload.mimeType === 'audio/wav' ? wavFrameCount(payload.base64Data) : null;
    if (!frames) return jsonError(400, 'Gebruik een geldig audiobestand van maximaal 4 minuten.');
    amount = frames;
  } else if (path === '/api/tts/single' || path === '/api/tts/dialogue') {
    kind = 'generation';
    if (path === '/api/tts/single') {
      if (typeof payload.text !== 'string' || !payload.text.trim() || payload.text.length > 12_000) {
        return jsonError(400, 'Schrijf een script van 1 tot 12.000 tekens.');
      }
    } else {
      const turns = payload.turns;
      if (!Array.isArray(turns) || turns.length === 0 || turns.length > 96 ||
          turns.some(t => !t || typeof t.text !== 'string' || !t.text.trim() || ![1, 2].includes(t.speaker)) ||
          turns.reduce((total, t) => total + t.text.length, 0) > 12_000) {
        return jsonError(400, 'Gebruik maximaal 96 tekstregels en 12.000 tekens per dialoog.');
      }
    }
    amount = 1;
  } else return jsonError(404, 'Onbekende verwerking.');

  const started = Date.now();
  const month = invoiceUsageMonth(started);
  try {
    const settled = await db.prepare(reserveSql)
      .bind(uid, requestId, month, kind, amount, started, amount, limitByKind[kind], uid, month, kind)
      .run();
    if (settled.meta.changes !== 1) {
      const duplicate = await db.prepare('SELECT state FROM speechos_usage_jobs WHERE uid = ? AND request_id = ?')
        .bind(uid, requestId).first<{state: string}>();
      return duplicate
        ? jsonError(409, 'Deze aanvraag is al verwerkt of wordt nog verwerkt.')
        : jsonError(429, 'Niet genoeg tegoed in deze kalendermaand.');
    }
  } catch { return jsonError(503, 'Verbruik kon niet worden gereserveerd. Er is niets gegenereerd.'); }

  let result: Response;
  try { result = await run(); }
  catch { result = jsonError(502, 'De verwerking is mislukt. Probeer het opnieuw.'); }
  try {
    await db.prepare(settleSql).bind(result.ok ? 'used' : 'released', Date.now(), uid, requestId).run();
  } catch {
    // An unsettled reservation remains counted so a timeout cannot exceed the monthly entitlement.
    console.error('SpeechOS: usage reservation could not be settled.');
  }
  return result;
}
