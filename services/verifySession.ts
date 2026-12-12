import { createRemoteJWKSet, jwtVerify } from 'jose';
import { firebaseProject, ownerEmail, accessCollection, allowsLogin, invoiceAccessState } from './speechAccess.ts';

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
export type AccessError = 401 | 403 | 503;
export type AccessDecision = { status: 200; uid: string; admin: boolean } | { status: AccessError };
export const accessErrors = {
  401: 'Login required.',
  403: 'Bevestig je e-mailadres en vraag toegang aan. De studio opent zodra je aanvraag én factuurbetaling zijn bevestigd.',
  503: 'Could not verify studio access. Please try again.',
} as const;

export async function studioAccess(header: string | null | undefined): Promise<AccessDecision> {
  const match = header?.match(/^Bearer ([A-Za-z0-9_.-]+)$/i);
  if (!match) return { status: 401 };
  const token = match[1];
  let payload;
  try {
    ({ payload } = await jwtVerify(token, keys, {
      issuer: 'https://securetoken.google.com/' + firebaseProject,
      audience: firebaseProject,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'auth_time'],
    }));
  } catch {
    return { status: 401 };
  }
  if (!payload.sub || payload.sub.length > 128) return { status: 401 };
  const firebase = payload.firebase as { sign_in_provider?: unknown } | undefined;
  if (payload.email_verified !== true || !allowsLogin(payload.email, firebase?.sign_in_provider)) return { status: 403 };
  if (payload.email === ownerEmail) return { status: 200, uid: payload.sub, admin: true };
  try {
    const uid = encodeURIComponent(payload.sub);
    const response = await fetch(
      'https://firestore.googleapis.com/v1/projects/' + firebaseProject +
      '/databases/(default)/documents/' + accessCollection + '/' + uid,
      { headers: { Authorization: 'Bearer ' + token, 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(6000) },
    );
    if (response.status === 404 || response.status === 403) return { status: 403 };
    if (!response.ok) return { status: 503 };
    const doc = await response.json() as { fields?: Record<string, { stringValue?: string; timestampValue?: string }> };
    const f = doc.fields;
    const state = invoiceAccessState(f?.status?.stringValue,
      Date.parse(f?.invoicePaidAt?.timestampValue ?? ''),
      Date.parse(f?.invoiceAccessUntil?.timestampValue ?? ''),
      f?.invoiceConfirmedBy?.stringValue);
    return state === 'active' && f?.email?.stringValue === payload.email
      ? { status: 200, uid: payload.sub, admin: false } : { status: 403 };
  } catch {
    return { status: 503 };
  }
}
