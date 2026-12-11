export const firebaseProject = 'speech-os';
export const ownerEmail = 'info@jamaldrenthe.com';
export const accessCollection = 'studioAccess';
export type AccessStatus = 'pending' | 'approved' | 'rejected';

export const testEmail = 'js.drenthe@gmail.com';
export function allowsLogin(email: unknown, provider: unknown): boolean {
  return typeof email === 'string' &&
    (provider === 'password' || (provider === 'google.com' && (email === ownerEmail || email === testEmail)));
}
