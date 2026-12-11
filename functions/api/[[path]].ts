import { studioAccess, accessErrors } from '../../services/verifySession';
import { speechRoutes } from '../../services/speechApi';

type Context = { request: Request; env: { GEMINI_API_KEY?: string } };

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (!Object.hasOwn(speechRoutes, path)) {
    return Response.json({ error: 'Unknown API route.' }, { status: 404 });
  }

  const access = await studioAccess(request.headers.get('authorization'));
  if (access !== 200) return Response.json({ error: accessErrors[access] }, { status: access });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ error: 'Expected a JSON object.' }, { status: 400 });
  }

  return speechRoutes[path as keyof typeof speechRoutes](body, env.GEMINI_API_KEY?.trim() || '');
}
