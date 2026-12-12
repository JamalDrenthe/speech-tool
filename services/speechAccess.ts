export const firebaseProject = 'speech-os';
export const ownerEmail = 'info@jamaldrenthe.com';
export const accessCollection = 'studioAccess';
export type AccessStatus = 'pending' | 'approved' | 'rejected';

export const testEmail = 'js.drenthe@gmail.com';
export function allowsLogin(email: unknown, provider: unknown): boolean {
  return typeof email === 'string' &&
    (provider === 'password' || (provider === 'google.com' && (email === ownerEmail || email === testEmail)));
}

export type StudioWorkflow = AccessStatus | 'awaiting-invoice' | 'invoice-expired' | 'active';

export function invoiceAccessState(
  status: unknown,
  paidAt: unknown,
  accessUntil: unknown,
  confirmedBy: unknown,
  now = Date.now(),
): StudioWorkflow | 'error' {
  if (status === 'pending' || status === 'rejected') return status;
  if (status !== 'approved') return 'error';
  if (typeof paidAt !== 'number' || !Number.isFinite(paidAt) || paidAt > now ||
      typeof accessUntil !== 'number' || !Number.isFinite(accessUntil) || accessUntil <= paidAt ||
      typeof confirmedBy !== 'string' || !confirmedBy.trim()) return 'awaiting-invoice';
  return accessUntil > now ? 'active' : 'invoice-expired';
}

const zone = 'Europe/Amsterdam';
const offsetFormat = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'longOffset' });
const endFormat = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'long', timeZone: zone });

// Date from an HTML input is the final calendar day of access in the Netherlands.
export function invoiceEndOfDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const day = Date.parse(value + 'T00:00:00.000Z');
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== value) return NaN;
  const next = day + 86_400_000;
  const offset = offsetFormat.formatToParts(next).find(part => part.type === 'timeZoneName')?.value;
  const match = offset?.match(/^GMT([+-])(\d{2}):(\d{2})$/);
  if (!match) return NaN;
  const minutes = (Number(match[2]) * 60 + Number(match[3])) * (match[1] === '-' ? -1 : 1);
  return next - minutes * 60_000;
}

export const invoiceLastDay = (accessUntil: number) => endFormat.format(accessUntil - 1);
