import { studioAccess, accessErrors } from '../../services/verifySession';
import { speechRoutes } from '../../services/speechApi';
import { maxPaidRequestBytes, runPaidSpeech, speechUsage, type UsageDB } from '../../services/usageQuota';

type Context = { request: Request; env: { GEMINI_API_KEY?: string; SPEECHOS_USAGE_DB?: UsageDB } };

class BodyTooLarge extends Error {}

async function readPaidJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > maxPaidRequestBytes) throw new BodyTooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Empty JSON body.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let json = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxPaidRequestBytes) { await reader.cancel().catch(() => undefined); throw new BodyTooLarge(); }
      json += decoder.decode(value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } finally { reader.releaseLock(); }
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  const path = new URL(request.url).pathname;
  const usage = path === '/api/usage';
  if (!usage && !Object.hasOwn(speechRoutes, path)) {
    return Response.json({ error: 'Unknown API route.' }, { status: 404 });
  }

  const access = await studioAccess(request.headers.get('authorization'));
  if (access.status !== 200) return Response.json({ error: accessErrors[access.status] }, { status: access.status });
  if (usage) return access.admin
    ? Response.json({ admin: true }, { headers: { 'Cache-Control': 'no-store' } })
    : speechUsage(env.SPEECHOS_USAGE_DB, access.uid);

  let body: unknown;
  try {
    body = access.admin ? await request.json() : await readPaidJson(request);
  } catch (error) {
    return error instanceof BodyTooLarge
      ? Response.json({ error: 'Het audiobestand of script is te groot.' }, { status: 413 })
      : Response.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ error: 'Expected a JSON object.' }, { status: 400 });
  }

  const run = () => speechRoutes[path as keyof typeof speechRoutes](body, env.GEMINI_API_KEY?.trim() || '');
  return access.admin ? run() : runPaidSpeech({
    db: env.SPEECHOS_USAGE_DB, uid: access.uid, path, body, requestId: request.headers.get('Idempotency-Key'), run,
  });
}
