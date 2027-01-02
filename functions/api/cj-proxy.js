const ALLOWED_ORIGINS = ['https://zenkai.cfd', 'https://zenkaii.pages.dev', 'http://localhost:5173'];

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : 'https://zenkai.cfd';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
  };
}

export const onRequest = async ({ request }) => {
  const origin = request.headers.get('Origin') || '';
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  const reqUrl = new URL(request.url);
  const target = reqUrl.searchParams.get('url');
  if (!target || !/^https?:\/\//i.test(target)) {
    return new Response('Missing url', { status: 400, headers: corsHeaders(origin) });
  }

  const ref = reqUrl.searchParams.get('referer') || 'https://cinejoy.pk/';
  const org = reqUrl.searchParams.get('origin') || 'https://cinejoy.pk';
  const hdrs = {
    'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    'Referer': ref,
    'Origin': org,
    'Accept': '*/*',
  };
  const range = request.headers.get('Range');
  if (range) hdrs['Range'] = range;

  const upstream = await fetch(target, { headers: hdrs, redirect: 'follow' });
  const ct = upstream.headers.get('Content-Type') || '';
  const isM3u8 = target.includes('.m3u8') || ct.toLowerCase().includes('mpegurl');

  if (upstream.ok && isM3u8) {
    const text = await upstream.text();
    const baseUrl = new URL(upstream.url || target);
    const selfOrigin = `${reqUrl.origin}${reqUrl.pathname}`;
    const wrap = (raw) => {
      const abs = new URL(raw, baseUrl).toString();
      return `${selfOrigin}?url=${encodeURIComponent(abs)}&referer=${encodeURIComponent(ref)}&origin=${encodeURIComponent(org)}`;
    };

    const rewritten = text
      .split(/\r?\n/)
      .map((line) => {
        const t = line.trim();
        if (!t) return line;
        if (t.startsWith('#')) {
          return line.replace(/URI="([^"]+)"/g, (_, u) => `URI="${wrap(u)}"`);
        }
        return wrap(t);
      })
      .join('\n');

    return new Response(rewritten, {
      status: 200,
      headers: {
        ...corsHeaders(origin),
        'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const outHeaders = new Headers(corsHeaders(origin));
  for (const h of ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges']) {
    const v = upstream.headers.get(h);
    if (v) outHeaders.set(h, v);
  }
  return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
};
