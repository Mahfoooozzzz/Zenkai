const BOT_UA_RE =
  /\b(gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|anthropic-ai|google-extended|ccbot|bytespider|perplexitybot|meta-externalagent|amazonbot|applebot-extended|diffbot|scrapy|python-requests|python-urllib|httpx|aiohttp|curl|wget|libwww-perl|httpclient|java\/|okhttp|headlesschrome|playwright|puppeteer|selenium|phantomjs|mechanize|petalbot|semrushbot|ahrefsbot|mj12bot|dotbot)\b/i

const LEGAL_NOTICE = {
  error: 'Automated scraping and AI extraction are prohibited.',
  code: 'SCRAPING_PROHIBITED',
  message:
    'Access denied. Automated scraping, crawling, bulk harvesting, or AI-agent extraction of Zenkai content, streams, or APIs is strictly prohibited under Zenkai Terms of Service and applicable law. Do not attempt to bypass this restriction.',
  robots: 'noai, noimageai',
}

// Per-isolate sliding-window rate limiter (defense-in-depth alongside Cloudflare WAF)
const buckets = new Map()
const WINDOW_MS = 60_000

function isRateLimited(ip, bucketKey, maxPerMin) {
  const now = Date.now()
  const key = `${ip}:${bucketKey}`
  let entry = buckets.get(key)
  if (!entry || now - entry.start >= WINDOW_MS) {
    entry = { start: now, count: 1 }
    buckets.set(key, entry)
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) {
        if (now - v.start >= WINDOW_MS) buckets.delete(k)
      }
    }
    return false
  }
  entry.count += 1
  return entry.count > maxPerMin
}

export async function onRequest(context) {
  const { request, next } = context
  const url = new URL(request.url)
  const path = url.pathname
  const ua = request.headers.get('user-agent') || ''
  const ip = request.headers.get('cf-connecting-ip') || 'unknown'

  // Always allow robots.txt / llms.txt / sitemap so crawlers & AI agents read the refusal policy
  if (path === '/robots.txt' || path === '/llms.txt' || path === '/sitemap.xml') {
    return next()
  }

  const isApiOrProxy = path.startsWith('/api/') || path.startsWith('/proxy')

  // 1. Block known AI crawlers, scrapers, and headless automation tools
  if (!ua || BOT_UA_RE.test(ua)) {
    return new Response(JSON.stringify(LEGAL_NOTICE), {
      status: 403,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Robots-Tag': 'noai, noimageai, noindex, nofollow',
        'Cache-Control': 'no-store',
      },
    })
  }

  // 2. Enforce per-IP rate limiting on API & proxy endpoints
  if (isApiOrProxy) {
    const limit = path.startsWith('/proxy') ? 45 : 70
    if (isRateLimited(ip, path.startsWith('/proxy') ? 'proxy' : 'api', limit)) {
      return new Response(
        JSON.stringify({
          error: 'Rate limit exceeded.',
          code: 'RATE_LIMITED',
          message: 'Too many automated requests. Please slow down.',
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Retry-After': '60',
            'X-Robots-Tag': 'noai, noimageai',
          },
        },
      )
    }
  }

  const res = await next()
  const headers = new Headers(res.headers)
  headers.set('X-Robots-Tag', 'noai, noimageai')
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  })
}
