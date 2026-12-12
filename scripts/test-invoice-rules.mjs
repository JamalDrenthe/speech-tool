import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteField, doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';

const rules = await readFile(new URL('../firestore.speech-os.rules', import.meta.url), 'utf8');
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with firebase emulators:exec against demo-speech-os.');
const env = await initializeTestEnvironment({ projectId: 'demo-speech-os', firestore: { rules } });
const verified = email => ({ email, email_verified: true, firebase: { sign_in_provider: 'password' } });
const owner = env.authenticatedContext('owner', {
  ...verified('info@jamaldrenthe.com'), firebase: { sign_in_provider: 'google.com' },
}).firestore();
const customer = env.authenticatedContext('applicant', verified('applicant@example.test')).firestore();
const wrongOwner = env.authenticatedContext('unverified', { ...verified('info@jamaldrenthe.com'), email_verified: false }).firestore();
const outsider = env.authenticatedContext('outsider', verified('outsider@example.test')).firestore();
const access = database => doc(database, 'studioAccess', 'applicant');
const pending = () => ({ status: 'pending', email: 'applicant@example.test', createdAt: serverTimestamp() });
const review = status => ({ status, reviewedBy: 'owner', reviewedAt: serverTimestamp() });
const payment = end => ({ invoicePaidAt: serverTimestamp(), invoiceConfirmedBy: 'owner', invoiceAccessUntil: Timestamp.fromMillis(end) });
const nextDay = Date.now() + 86_400_000;

try {
  await env.clearFirestore();
  await assertFails(setDoc(access(customer), { ...pending(), ...payment(nextDay) }));
  await assertSucceeds(setDoc(access(customer), pending()));
  await assertSucceeds(getDoc(access(customer)));
  await assertFails(getDoc(access(outsider)));
  await assertFails(updateDoc(access(customer), review('approved')));
  await assertFails(updateDoc(access(wrongOwner), review('approved')));
  await assertFails(updateDoc(access(owner), payment(nextDay)));
  await assertFails(updateDoc(access(owner), { ...review('approved'), ...payment(nextDay) }));
  await assertSucceeds(updateDoc(access(owner), review('approved')));
  assert.equal((await getDoc(access(customer))).data().invoicePaidAt, undefined);
  await assertFails(updateDoc(access(customer), payment(nextDay)));
  await assertFails(updateDoc(access(owner), payment(Date.now() - 3_600_000)));
  await assertFails(updateDoc(access(owner), payment(Date.now() + 367 * 86_400_000)));
  await assertFails(updateDoc(access(owner), { ...payment(nextDay), invoiceConfirmedBy: 'someone-else' }));
  await assertSucceeds(updateDoc(access(owner), payment(nextDay)));
  assert.equal((await getDoc(access(customer))).data().invoiceAccessUntil.toMillis(), nextDay);
  await assertFails(updateDoc(access(owner), payment(nextDay - 1000)));
  await assertSucceeds(updateDoc(access(owner), payment(nextDay + 1000)));
  await assertFails(updateDoc(access(owner), review('rejected')));
  await assertSucceeds(updateDoc(access(owner), {
    ...review('rejected'), invoicePaidAt: deleteField(), invoiceAccessUntil: deleteField(), invoiceConfirmedBy: deleteField(),
  }));
  assert.equal((await getDoc(access(customer))).data().invoiceAccessUntil, undefined);
  console.log('Invoice/firestore integration: 19 assertions passed.');
} finally {
  await env.cleanup();
}
