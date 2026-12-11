import { createRemoteJWKSet, jwtVerify } from 'jose';

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export async function hasSession(header: string | null | undefined) {
  if (!header?.startsWith('Bearer ')) return false;
  try {
    const { payload } = await jwtVerify(header.slice(7), keys, {
      issuer: 'https://securetoken.google.com/speechos-dev',
      audience: 'speechos-dev',
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'auth_time'],
    });
    return typeof payload.sub === 'string' && payload.sub.length > 0;
  } catch {
    return false;
  }
}
