import type { NextRequest } from 'next/server';

type RouteContext = { params: Promise<{ path: string[] }> };

async function forward(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  if (path.some((segment) => !/^[\w-]+$/.test(segment))) return new Response(null, { status: 404 });
  const api = process.env.BACKEND_URL ?? 'http://127.0.0.1:3001';
  const url = new URL(`/api/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`, api);
  const headers = new Headers();
  for (const name of ['content-type', 'cookie', 'x-cloudops-request']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const hasBody = ['POST', 'PUT', 'PATCH'].includes(request.method);

  try {
    const upstream = await fetch(url, {
      method: request.method, headers, body: hasBody ? await request.text() : undefined,
      cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(12_000),
    });
    const outgoing = new Headers({ 'cache-control': 'no-store' });
    const contentType = upstream.headers.get('content-type');
    if (contentType) outgoing.set('content-type', contentType);
    for (const cookie of upstream.headers.getSetCookie()) outgoing.append('set-cookie', cookie);
    return new Response(upstream.body, { status: upstream.status, headers: outgoing });
  } catch {
    return Response.json({ message: 'L’API est momentanément indisponible.' }, { status: 502 });
  }
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
