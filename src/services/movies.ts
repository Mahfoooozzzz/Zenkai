/** Movies + TV: TMDB catalogue (through /api/movies) and the embed servers (through /api/providers). */
import { apiUrl } from './api'
import { listProviders, providerUrl } from '../lib/providers'
import { isExtensionActive } from '../lib/useCompanion'
import {
  getHelperBaseUrl,
  helperProxyUrl,
  isHelperApkActive,
  probeHelperApk,
} from '../lib/helperClient'

export const DIRECT_MOVIE_SERVER_IDS = new Set<string>([
])

export type MediaType = 'movie' | 'tv'

export interface MovieItem {
  id: number
  type: MediaType
  title: string
  poster: string | null
  backdrop: string | null
  year: string | null
  rating: number | null
  overview: string
  genreIds: number[]
}

export interface MovieDetails extends MovieItem {
  tagline: string | null
  runtime: number | null
  status: string | null
  certification: string | null
  genres: { id: number; name: string }[]
  logo: string | null
  trailer: string | null
  votes: number | null
  language: string | null
  seasons: { n: number; name: string; episodes: number }[]
  cast: { id: number; name: string; character: string; photo: string | null }[]
  similar: MovieItem[]
  imdbId: string | null
}

export interface EpisodeItem {
  n: number
  name: string
  overview: string
  still: string | null
  runtime: number | null
  air: string | null
}

export const img = (path: string | null | undefined, size: 'w185' | 'w342' | 'w500' | 'w780' | 'w1280' | 'original' = 'w500') =>
  path ? `https://image.tmdb.org/t/p/${size}${path}` : null

/* ---------------- raw TMDB shapes (only what we read) ---------------- */
interface RawItem {
  id: number
  media_type?: string
  title?: string
  name?: string
  poster_path?: string | null
  backdrop_path?: string | null
  release_date?: string
  first_air_date?: string
  vote_average?: number
  overview?: string
  genre_ids?: number[]
}
interface RawPage {
  results?: RawItem[]
  page?: number
  total_pages?: number
}

const toItem = (r: RawItem, fallback: MediaType): MovieItem | null => {
  const type: MediaType = r.media_type === 'tv' ? 'tv' : r.media_type === 'movie' ? 'movie' : fallback
  if (r.media_type && r.media_type !== 'movie' && r.media_type !== 'tv') return null // people in multi-search
  const title = r.title ?? r.name
  if (!title) return null
  const date = r.release_date ?? r.first_air_date ?? ''
  return {
    id: r.id,
    type,
    title,
    poster: r.poster_path ?? null,
    backdrop: r.backdrop_path ?? null,
    year: date ? date.slice(0, 4) : null,
    rating: r.vote_average ? Math.round(r.vote_average * 10) / 10 : null,
    overview: r.overview ?? '',
    genreIds: r.genre_ids ?? [],
  }
}

const mem = new Map<string, Promise<unknown>>()

// MovieBox stream service (Hugging Face Space, Railway, or custom proxy): set VITE_MOVIEBOX_PROXY_URL; when unset the Pages worker is used
const RAILWAY_URL = (
  (import.meta.env.VITE_MOVIEBOX_PROXY_URL as string | undefined) ||
  (import.meta.env.VITE_RAILWAY_URL as string | undefined) ||
  (import.meta.env.VITE_BACKEND_URL as string | undefined) ||
  ''
).replace(/\/+$/, '')

async function get<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v))
  const tail = qs.toString() ? `?${qs}` : ''
  const url = apiUrl(`/api/${path}${tail}`)
  const hit = mem.get(url)
  if (hit) return hit as Promise<T>

  const p = (async () => {
    // TMDB data comes from our own Pages worker (it holds the TMDB keys); the Railway/Space service only resolves streams
    const res = await fetch(url).catch(() => null)
    const data = res ? ((await res.json().catch(() => null)) as T | { error?: string } | null) : null
    if (!res || !res.ok || !data) throw new Error((data as { error?: string } | null)?.error ?? `Request failed`)
    return data as T
  })()
  mem.set(url, p)
  p.catch(() => mem.delete(url))
  return p
}

export interface Page {
  items: MovieItem[]
  page: number
  totalPages: number
}

const toPage = (d: RawPage, type: MediaType): Page => ({
  items: (d.results ?? []).map((r) => toItem(r, type)).filter((x): x is MovieItem => !!x && !!x.poster),
  page: d.page ?? 1,
  totalPages: Math.min(d.total_pages ?? 1, 500),
})

export type Shelf = 'trending' | 'popular' | 'top_rated' | 'now_playing' | 'upcoming' | 'airing_today' | 'on_the_air'

export async function fetchShelf(type: MediaType, shelf: Shelf, page = 1): Promise<Page> {
  const path = shelf === 'trending' ? `movies/trending/${type}/week` : `movies/${type}/${shelf}`
  return toPage(await get<RawPage>(path, { page }), type)
}

export const SORTS = [
  { id: 'popularity.desc', label: 'Popular' },
  { id: 'vote_average.desc', label: 'Top rated' },
  { id: 'primary_release_date.desc', label: 'Newest' },
] as const
export type SortId = (typeof SORTS)[number]['id']

export interface BrowseQuery {
  type: MediaType
  query?: string
  genre?: number | null
  year?: string
  sort?: SortId
  page?: number
}

export async function browse(q: BrowseQuery): Promise<Page> {
  const page = q.page ?? 1
  if (q.query?.trim()) return toPage(await get<RawPage>(`movies/search/${q.type}`, { query: q.query.trim(), page, year: undefined }), q.type)
  const tv = q.type === 'tv'
  let sort: string = q.sort ?? 'popularity.desc'
  if (tv && sort === 'primary_release_date.desc') sort = 'first_air_date.desc'
  return toPage(
    await get<RawPage>(`movies/discover/${q.type}`, {
      sort_by: sort,
      with_genres: q.genre ?? undefined,
      [tv ? 'first_air_date_year' : 'primary_release_year']: q.year || undefined,
      // top-rated lists are noisy without a vote floor
      'vote_count.gte': sort.startsWith('vote_average') ? 300 : undefined,
      page,
    }),
    q.type,
  )
}

/** Search endpoint (/api/movies/search): movies and shows together, already normalised by the server. */
export async function searchAll(query: string, type?: MediaType): Promise<MovieItem[]> {
  const t = type ?? 'multi'
  const d = await get<RawPage>(`movies/search/${t}`, { query: query.trim() })
  return (d.results ?? []).map((r) => toItem(r, type ?? 'movie')).filter((x): x is MovieItem => !!x && !!x.poster).slice(0, 20)
}

interface RawDetails extends RawItem {
  tagline?: string
  runtime?: number
  episode_run_time?: number[]
  status?: string
  vote_count?: number
  original_language?: string
  genres?: { id: number; name: string }[]
  external_ids?: { imdb_id?: string | null }
  imdb_id?: string | null
  seasons?: { season_number: number; name: string; episode_count: number }[]
  images?: { logos?: { file_path: string; iso_639_1: string | null; vote_average: number }[] }
  videos?: { results?: { site: string; type: string; key: string; official?: boolean }[] }
  credits?: { cast?: { id: number; name: string; character: string; profile_path: string | null }[] }
  similar?: RawPage
  release_dates?: { results?: { iso_3166_1: string; release_dates?: { certification?: string }[] }[] }
  content_ratings?: { results?: { iso_3166_1: string; rating?: string }[] }
}

export async function fetchDetails(type: MediaType, id: number): Promise<MovieDetails> {
  const d = await get<RawDetails>(`movies/${type}/${id}`, {
    append_to_response: `credits,videos,similar,images,external_ids,${type === 'movie' ? 'release_dates' : 'content_ratings'}`,
    include_image_language: 'en,null',
  })
  const base = toItem({ ...d, media_type: type }, type)
  if (!base) throw new Error('Title not found')
  const logos = (d.images?.logos ?? []).filter((l) => !l.file_path.toLowerCase().endsWith('.svg'))
  const logo = logos.sort((a, b) => Number(b.iso_639_1 === 'en') - Number(a.iso_639_1 === 'en') || b.vote_average - a.vote_average)[0]?.file_path ?? null
  const vids = d.videos?.results ?? []
  const yt = vids.find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) ?? vids.find((v) => v.site === 'YouTube' && /trailer|teaser/i.test(v.type))
  const cert =
    d.content_ratings?.results?.find((r) => r.iso_3166_1 === 'US')?.rating ||
    d.release_dates?.results?.find((r) => r.iso_3166_1 === 'US')?.release_dates?.find((x) => x.certification)?.certification ||
    null
  return {
    ...base,
    tagline: d.tagline || null,
    runtime: d.runtime || d.episode_run_time?.[0] || null,
    status: d.status || null,
    certification: cert,
    genres: d.genres ?? [],
    logo,
    trailer: yt?.key ?? null,
    votes: d.vote_count ?? null,
    language: d.original_language ?? null,
    seasons: (d.seasons ?? []).filter((s) => s.season_number > 0 && s.episode_count > 0).map((s) => ({ n: s.season_number, name: s.name, episodes: s.episode_count })),
    cast: (d.credits?.cast ?? []).slice(0, 18).map((c) => ({ id: c.id, name: c.name, character: c.character, photo: c.profile_path })),
    similar: (d.similar?.results ?? []).map((r) => toItem(r, type)).filter((x): x is MovieItem => !!x && !!x.poster).slice(0, 18),
    imdbId: d.external_ids?.imdb_id ?? d.imdb_id ?? null,
  }
}

export async function fetchEpisodes(id: number, season: number): Promise<EpisodeItem[]> {
  const d = await get<{ episodes?: { episode_number: number; name?: string; overview?: string; still_path?: string | null; runtime?: number | null; air_date?: string | null }[] }>(`movies/tv/${id}/season/${season}`)
  return (d.episodes ?? []).map((e) => ({ n: e.episode_number, name: e.name ?? `Episode ${e.episode_number}`, overview: e.overview ?? '', still: e.still_path ?? null, runtime: e.runtime ?? null, air: e.air_date ?? null }))
}

/* ---------------- genres (static, so browse never waits on a request) ---------------- */
export const MOVIE_GENRES: { id: number; name: string }[] = [
  { id: 28, name: 'Action' }, { id: 12, name: 'Adventure' }, { id: 16, name: 'Animation' }, { id: 35, name: 'Comedy' },
  { id: 80, name: 'Crime' }, { id: 99, name: 'Documentary' }, { id: 18, name: 'Drama' }, { id: 10751, name: 'Family' },
  { id: 14, name: 'Fantasy' }, { id: 36, name: 'History' }, { id: 27, name: 'Horror' }, { id: 10402, name: 'Music' },
  { id: 9648, name: 'Mystery' }, { id: 10749, name: 'Romance' }, { id: 878, name: 'Sci-Fi' }, { id: 53, name: 'Thriller' },
  { id: 10752, name: 'War' }, { id: 37, name: 'Western' },
]
export const TV_GENRES: { id: number; name: string }[] = [
  { id: 10759, name: 'Action & Adventure' }, { id: 16, name: 'Animation' }, { id: 35, name: 'Comedy' }, { id: 80, name: 'Crime' },
  { id: 99, name: 'Documentary' }, { id: 18, name: 'Drama' }, { id: 10751, name: 'Family' }, { id: 10762, name: 'Kids' },
  { id: 9648, name: 'Mystery' }, { id: 10764, name: 'Reality' }, { id: 10765, name: 'Sci-Fi & Fantasy' }, { id: 10768, name: 'War & Politics' },
  { id: 37, name: 'Western' },
]
export const genreName = (type: MediaType, id: number) => (type === 'tv' ? TV_GENRES : MOVIE_GENRES).find((g) => g.id === id)?.name

export const movieHref = (m: Pick<MovieItem, 'type' | 'id'>) => `/movies/${m.type}/${m.id}`
export const watchHref = (m: Pick<MovieItem, 'type' | 'id'>, s?: number, e?: number) =>
  `/movies/watch/${m.type}/${m.id}${m.type === 'tv' ? `?s=${s ?? 1}&e=${e ?? 1}` : ''}`

/* ---------------- embed servers (server-side registry; URLs are only resolved on request) ---------------- */
export interface Provider {
  id: string
  label: string
  /** e.g. 'Multi audio', '4K' */
  tags: string[]
}

export const fetchProviders = async (type: MediaType): Promise<Provider[]> => listProviders(type)

export interface MovieDub {
  id: string
  label: string
  selected?: boolean
}

export interface MovieStream {
  quality: string
  resolutionNum?: number
  format: string
  size?: number
  sizeLabel?: string | null
  duration?: number
  streamUrl: string
  proxyStreamUrl?: string
  downloadUrl: string
  downloadFileName?: string
  rawStreamUrl?: string
  url?: string
}

export interface MovieStreamResult {
  success: boolean
  error?: string
  server: string
  title: string
  subjectId: string
  streamUrl: string
  proxyStreamUrl?: string
  downloadUrl?: string
  downloadFileName?: string
  rawStreamUrl: string
  quality: string
  format: string
  duration?: number
  dubs: MovieDub[]
  streams: MovieStream[]
  subtitles?: { id: string; label: string; language: string; lang: string; url: string; source: string }[]
  referer: string
}


// When the Zenkai extension is installed it injects window.__ZENKAI_COMPANION__.
// We use that to send the correct Referer/Origin so the MovieBox CDN accepts direct requests.
function getExtensionHeaders(): Record<string, string> {
  if (typeof window !== 'undefined' && (window as any).__ZENKAI_COMPANION__) {
    return {
      Referer: 'https://123moviesfree.club/',
      Origin: 'https://123moviesfree.club',
    }
  }
  return {}
}

export async function fetchMovieBoxStream(p: {
  id: number
  type: MediaType
  season?: number
  episode?: number
  title?: string
  year?: string
  dubId?: string | null
  imdbId?: string | null
  regional?: boolean
  serverId?: string | null
  fresh?: boolean
}): Promise<MovieStreamResult> {
  const rawServer = (p.serverId || 'moviebox').toLowerCase()
  const helperServer = rawServer === 'moviebox-regional' ? 'moviebox' : rawServer
  const isMovieBoxVariant = rawServer === 'moviebox' || rawServer === 'moviebox-regional'

  const qs = new URLSearchParams({
    id: String(p.id),
    type: p.type,
    s: String(p.season ?? 1),
    e: String(p.episode ?? 1),
    server: helperServer,
  })
  if (p.title) qs.set('title', p.title)
  if (p.year) qs.set('year', p.year)
  if (p.dubId) qs.set('dub', p.dubId)
  if (p.imdbId) qs.set('imdb', p.imdbId)
  if (p.regional) qs.set('regional', 'true')
  if (p.fresh) qs.set('fresh', '1')

  let data: any = null
  let resOk = false
  let helperAttemptError: string | null = null

  // 0. Preferred: On-device / Same-Wi-Fi Zenkai Helper APK bridge (bypasses Cloudflare limits completely)
  const helperReady = isHelperApkActive() || (await probeHelperApk(true))
  if (helperReady) {
    for (let attempt = 0; attempt < 2 && !resOk; attempt++) {
      try {
        const attemptQs = new URLSearchParams(qs)
        if (attempt > 0) attemptQs.set('fresh', '1')
        const helperRes = await fetch(`${getHelperBaseUrl()}/api/movies/stream?${attemptQs}`, {
          signal: AbortSignal.timeout(isMovieBoxVariant ? 22000 : 48000),
          cache: 'no-store',
        })
        if (helperRes.ok) {
          const d = await helperRes.json().catch(() => null)
          if (d && d.success === true && (d.streams?.length > 0 || d.streamUrl)) {
            data = d
            resOk = true
            break
          } else if (d?.error) {
            helperAttemptError = d.error
          }
        }
      } catch (e) {
        helperAttemptError = (e as Error)?.message || null
      }
      if (!resOk && attempt === 0) {
        await new Promise((r) => setTimeout(r, 350))
      }
    }
  } else if (!isMovieBoxVariant) {
    throw new Error(
      `HELPER_APK_REQUIRED:${rawServer} runs locally through Zenkai Helper APK to bypass Cloudflare limits. Download or open Zenkai Helper APK to play directly.`,
    )
  }

  // 1. Primary fallback for MovieBox: Direct Railway midman call
  if (!resOk && isMovieBoxVariant && RAILWAY_URL) {
    const railwayUrl = `${RAILWAY_URL}/api/movies/stream?${qs}`
    try {
      const res = await fetch(railwayUrl, {
        signal: AbortSignal.timeout(8000),
        headers: getExtensionHeaders(),
      })
      if (res.ok) {
        const d = await res.json().catch(() => null)
        if (d && d.success === true && (d.streams?.length > 0 || d.streamUrl)) {
          if (!d.streams?.length && d.streamUrl) {
            d.streams = [{
              quality: d.quality || '1080p',
              format: d.format || 'MP4',
              url: d.rawStreamUrl || d.streamUrl,
              streamUrl: d.streamUrl,
              downloadUrl: d.downloadUrl,
            }]
          }
          data = d
          resOk = true
        } else if (d?.embedServers?.length && !data) {
          data = d
        }
      }
    } catch {}
  }

  // 2. Secondary fallback for MovieBox: Cloudflare Pages Worker
  if (!resOk && isMovieBoxVariant) {
    try {
      const res = await fetch(apiUrl(`/api/movies/stream?${qs}`))
      if (res.ok) {
        const d = await res.json().catch(() => null)
        if (d && d.success === true && d.streams?.length > 0) {
          const validStreams = d.streams.filter((s: MovieStream) => !/ailok\.pe/.test(s.url || s.streamUrl || ''))
          if (validStreams.length > 0) {
            data = { ...d, streams: validStreams }
            resOk = true
          }
        } else if (d?.embedServers?.length && !data) {
          data = d
        }
      }
    } catch {}
  }

  if (!data?.success || !data?.streams?.length) {
    throw new Error(data?.error ?? helperAttemptError ?? `${rawServer} stream not available for this title`)
  }

  // Ensure subtitles are populated even if primary midman did not return them
  let rawSubs = data.subtitles || []
  if (!rawSubs.length && (p.imdbId || p.id)) {
    try {
      let imdbId = p.imdbId
      if (!imdbId && p.id) {
        const ext = await get<{ imdb_id?: string }>(`movies/${p.type}/${p.id}/external_ids`).catch(() => null)
        imdbId = ext?.imdb_id
      }
      if (imdbId) {
        const osUrl = p.type === 'movie'
          ? `https://opensubtitles-v3.strem.io/subtitles/movie/${imdbId}.json`
          : `https://opensubtitles-v3.strem.io/subtitles/series/${imdbId}:${p.season ?? 1}:${p.episode ?? 1}.json`
        const osResp = await fetch(osUrl, { signal: AbortSignal.timeout(5000) }).catch(() => null)
        if (osResp?.ok) {
          const osData = await osResp.json().catch(() => null)
          const LANGS: Record<string, string> = {
            eng: 'English', spa: 'Spanish', fre: 'French', fra: 'French', ger: 'German', deu: 'German',
            ita: 'Italian', por: 'Portuguese', pob: 'Portuguese (BR)', ara: 'Arabic', rus: 'Russian',
            hin: 'Hindi', jpn: 'Japanese', chi: 'Chinese', zho: 'Chinese', ind: 'Indonesian', tha: 'Thai',
            vie: 'Vietnamese', kor: 'Korean', tur: 'Turkish', pol: 'Polish', dut: 'Dutch', nld: 'Dutch',
            mal: 'Malayalam', ben: 'Bengali', tam: 'Tamil', tel: 'Telugu'
          }
          const count: Record<string, number> = {}
          rawSubs = (osData?.subtitles || []).slice(0, 60).map((s: { id?: string; lang?: string; url: string }, idx: number) => {
            const lKey = s.lang || 'eng'
            const language = LANGS[lKey] || (lKey ? lKey[0].toUpperCase() + lKey.slice(1) : 'English')
            count[language] = (count[language] || 0) + 1
            return {
              id: s.id || `os_${idx}`,
              label: count[language] > 1 ? `${language} #${count[language]}` : language,
              language,
              lang: lKey,
              url: s.url,
              source: 'OpenSubtitles'
            }
          })
        }
      }
    } catch (subErr) {
      console.warn('[MovieBox] Client-side subtitles fallback failed:', subErr)
    }
  }

  const isLocalHost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const resolveProxyStreamUrl = (u?: string, rawUrl?: string) => {
    if (!u) return u
    if (u.startsWith('http://127.0.0.1:')) return u

    if (helperReady && rawUrl && (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) && !u.startsWith('http://127.0.0.1:')) {
      return helperProxyUrl(rawUrl)
    }

    const isWebMirror = (rawUrl && rawUrl.includes('bcdnxw')) || u.includes('bcdnxw')

    // On local machine (dev server), ALWAYS use the local domestic proxy for bcdnxw
    if (isLocalHost && isWebMirror) {
      let target = rawUrl
      if (!target && u.includes('url=')) {
        try {
          const parsed = new URL(u, window.location.href)
          target = parsed.searchParams.get('url') || undefined
        } catch {}
      }
      return `/proxy?url=${encodeURIComponent(target || u)}&referer=${encodeURIComponent('https://123moviesfree.club/')}`
    }

    if (u.startsWith('http://') || u.startsWith('https://')) return u

    if (isWebMirror) {
      return apiUrl(u.startsWith('/proxy') ? u : `/proxy?url=${encodeURIComponent(rawUrl || u)}&referer=${encodeURIComponent('https://123moviesfree.club/')}`)
    }

    return RAILWAY_URL ? `${RAILWAY_URL}${u}` : apiUrl(u)
  }

  const resolveStreamUrl = (u?: string, rawUrl?: string) => {
    if (!u) return u
    if (u.startsWith('http://127.0.0.1:')) return u

    // Only Chrome Extension injects headers transparently via declarativeNetRequest on raw URLs
    if (!helperReady && isExtensionActive()) {
      let directUrl = rawUrl
      if (!directUrl && u.includes('url=')) {
        try {
          const parsed = new URL(u, typeof window !== 'undefined' ? window.location.href : 'http://localhost')
          directUrl = parsed.searchParams.get('url') || undefined
        } catch {}
      }
      if (directUrl && (directUrl.startsWith('http://') || directUrl.startsWith('https://'))) {
        return directUrl
      }
    }

    return resolveProxyStreamUrl(u, rawUrl)
  }

  const resolveSubUrl = (u: string) => {
    if (!u) return u
    if (u.startsWith('http://127.0.0.1:')) return u
    if (helperReady && /^https?:\/\//i.test(u) && !u.includes('/proxy?')) {
      return helperProxyUrl(u, 'https://opensubtitles.org/')
    }
    return resolveStreamUrl(u)
  }

  return {
    ...data,
    proxyStreamUrl: resolveProxyStreamUrl(data.streamUrl, data.rawStreamUrl),
    streamUrl: resolveStreamUrl(data.streamUrl, data.rawStreamUrl),
    downloadUrl: data.downloadUrl ? resolveProxyStreamUrl(data.downloadUrl, data.rawStreamUrl) : undefined,
    downloadFileName: data.downloadFileName,
    streams: (data.streams || []).map((s: MovieStream) => {
      const direct = s.url || s.rawStreamUrl || ''
      const proxied = resolveProxyStreamUrl(s.streamUrl, s.url)
      return {
        ...s,
        rawStreamUrl: direct,
        proxyStreamUrl: proxied,
        streamUrl: resolveStreamUrl(s.streamUrl, s.url),
        downloadUrl: s.downloadUrl ? resolveProxyStreamUrl(s.downloadUrl, s.url) : undefined,
        downloadFileName: s.downloadFileName,
      }
    }),
    subtitles: (rawSubs || []).map((s: { id: string; label: string; language: string; lang: string; url: string; source: string }) => ({
      ...s,
      url: resolveSubUrl(s.url),
    })),
  }
}

export const fetchDirectMovieStream = fetchMovieBoxStream

export async function resolveProvider(p: { providerId: string; type: MediaType; tmdbId: number; season?: number; episode?: number }): Promise<string> {
  const url = providerUrl(p.providerId, p.type, p.tmdbId, p.season ?? 1, p.episode ?? 1)
  if (!url) throw new Error('Could not load this server')
  return url
}

export interface WebScannedServer {
  id: string
  name: string
  tags: string[]
  result: MovieStreamResult
}

export function getLovableBaseUrl(): string {
  const raw = (import.meta.env.VITE_STREAM_PROXY_URL as string | undefined) || 'https://webpage-launchpad.lovable.app/api/public/proxy'
  try {
    return new URL(raw).origin
  } catch {
    return 'https://webpage-launchpad.lovable.app'
  }
}

export function getAwsResolverBaseUrl(): string {
  const raw = (import.meta.env.VITE_AWS_RESOLVER_URL as string | undefined) || 'https://gh7n4xohf6qaj4awhe62dzuge40blner.lambda-url.ap-south-1.on.aws'
  return raw.replace(/\/+$/, '')
}

export const DEFAULT_WEB_SERVERS = [
  { id: 'hdplay4u', name: 'HDPlay4u', tags: ['HLS', 'Multi-Audio'], provider: 'aws' as const },
  { id: 'cinejoy_light', name: 'Cinejoy Light', tags: ['HLS', '4K', 'Captions'], provider: 'aws' as const },
  { id: 'cinejoy_nebula', name: 'Cinejoy Nebula', tags: ['HLS', 'Fast'], provider: 'aws' as const },
  { id: 'cinejoy_solara', name: 'Cinejoy Solara', tags: ['HLS', 'Multi'], provider: 'aws' as const },
  { id: 'cinejoy_polaris', name: 'Cinejoy Polaris', tags: ['HLS', 'Captions'], provider: 'aws' as const },
  { id: 'vidrock', name: 'VidRock', tags: ['HLS', 'Fast'], provider: 'lovable' as const },
  { id: 'fmftp', name: 'FM FTP', tags: ['Direct', 'MP4/MKV'], provider: 'lovable' as const },
  { id: 'movy', name: 'Movy', tags: ['HLS', 'English', 'Hindi'], provider: 'aws' as const },
  { id: 'rivestream', name: 'RiveStream', tags: ['HLS', 'Multi-Mirror', 'Hindi'], provider: 'aws' as const },
  { id: 'cno', name: 'CNO', tags: ['HLS', '4K'], provider: 'aws' as const },
  { id: 'hicine', name: 'Hicine', tags: ['Direct', '4K', 'Hindi'], provider: 'aws' as const },
]

export async function scanWebMovieServers(p: {
  tmdbId: number
  imdbId?: string | null
  type: MediaType
  season?: number
  episode?: number
  title?: string
  signal?: AbortSignal
  onServerAvailable?: (srv: WebScannedServer) => void
}): Promise<WebScannedServer[]> {
  const base = getLovableBaseUrl()
  const awsBase = getAwsResolverBaseUrl()
  const serverDefs: Array<{ id: string; name: string; tags: string[]; provider: 'lovable' | 'aws' }> = [...DEFAULT_WEB_SERVERS]
  try {
    const srvRes = await fetch(`${base}/api/public/movie-servers`, { signal: p.signal })
    if (srvRes.ok) {
      const srvJson = await srvRes.json()
      if (Array.isArray(srvJson.servers)) {
        for (const s of srvJson.servers) {
          if (s?.id && s.id !== 'hdplay4u' && !serverDefs.some((d) => d.id === s.id)) {
            serverDefs.push({ id: s.id, name: s.name || s.id, tags: s.tags || [], provider: 'lovable' })
          }
        }
      }
    }
  } catch {}

  const out: WebScannedServer[] = []
  const acdnPromise = (async () => {
    try {
      const { resolveAcdnTmdbClient } = await import('../lib/acdnClient')
      const hit = await resolveAcdnTmdbClient({
        tmdbId: p.tmdbId,
        type: p.type,
        season: p.season ?? 1,
        episode: p.episode ?? 1,
      })
      if (!hit?.streamUrl) return
      const entry: WebScannedServer = {
        id: 'web:acdn',
        name: 'ACDN',
        tags: ['HLS', 'Multi-Audio', 'AnimeSalt'],
        result: {
          success: true,
          server: 'acdn',
          subjectId: String(p.tmdbId),
          title: p.title || 'Movie',
          streamUrl: hit.streamUrl,
          proxyStreamUrl: hit.streamUrl,
          rawStreamUrl: hit.streamUrl,
          downloadUrl: hit.streamUrl,
          quality: 'Auto',
          format: hit.kind === 'hls' ? 'hls' : 'mp4',
          dubs: [],
          streams: [
            {
              quality: 'Auto',
              format: hit.kind === 'hls' ? 'hls' : 'mp4',
              url: hit.streamUrl,
              streamUrl: hit.streamUrl,
              proxyStreamUrl: hit.streamUrl,
              rawStreamUrl: hit.streamUrl,
              downloadUrl: hit.streamUrl,
            },
          ],
          subtitles: hit.subtitles.map((sub, idx) => ({
            id: `acdn_sub_${idx}`,
            label: sub.label || 'Subtitle',
            language: 'en',
            lang: 'en',
            url: sub.file,
            source: 'ACDN',
          })),
          referer: hit.referer,
        },
      }
      out.push(entry)
      p.onServerAvailable?.(entry)
    } catch {}
  })()

  const fmftpMultiPromise = (async () => {
    try {
      if (p.type !== 'movie') return
      const apiUrl = p.tmdbId > 0
        ? `https://fmftp.net/api/movies?tmdb_id=${p.tmdbId}`
        : `https://fmftp.net/api/movies?q=${encodeURIComponent(p.title || '')}`
      const proxiedApi = `${base}/api/public/proxy?url=${encodeURIComponent(apiUrl)}&referer=${encodeURIComponent('https://fmftp.net/')}`
      const res = await fetch(proxiedApi, { signal: p.signal })
      if (!res.ok) return
      const json = await res.json()
      const arr = Array.isArray(json?.data) ? json.data : []
      const matches = arr.filter((item: any) =>
        (p.tmdbId > 0 && Number(item?.tmdb_id) === p.tmdbId) ||
        (p.imdbId && item?.imdb_id && String(item.imdb_id).toLowerCase() === p.imdbId.toLowerCase())
      )
      if (matches.length <= 1) return
      matches.forEach((item: any, idx: number) => {
        const fmId = Number(item?.id)
        if (!fmId) return
        const libName = String(item?.Library?.name || (idx === 0 ? 'English' : `Audio ${idx + 1}`)).trim()
        const isHindi = /hindi|hin/i.test(libName) || /hindidub/i.test(String(item?.file_path || ''))
        const audioLabel = isHindi ? 'Hindi' : (/hollywood/i.test(libName) ? 'English' : libName)
        const rawDl = `https://fmftp.net/api/download/movie/${fmId}`
        const proxyDl = `${base}/api/public/proxy?url=${encodeURIComponent(rawDl)}&referer=${encodeURIComponent('https://fmftp.net/')}`
        const fp = String(item?.file_path || '')
        const fmt = fp.toLowerCase().endsWith('.mkv') ? 'mkv' : 'mp4'
        const srvId = idx === 0 ? 'web:fmftp' : `web:fmftp_${fmId}`
        if (out.some((e) => e.id === srvId)) return
        const entry: WebScannedServer = {
          id: srvId,
          name: `FM FTP (${audioLabel})`,
          tags: ['Direct', fmt.toUpperCase(), audioLabel],
          result: {
            success: true,
            server: srvId.replace('web:', ''),
            subjectId: String(p.tmdbId),
            title: p.title || 'Movie',
            streamUrl: proxyDl,
            proxyStreamUrl: proxyDl,
            rawStreamUrl: rawDl,
            downloadUrl: proxyDl,
            quality: '1080p',
            format: fmt,
            dubs: [],
            streams: [
              {
                quality: '1080p',
                format: fmt,
                url: rawDl,
                streamUrl: proxyDl,
                proxyStreamUrl: proxyDl,
                rawStreamUrl: rawDl,
                downloadUrl: proxyDl,
              },
            ],
            subtitles: [],
            referer: 'https://fmftp.net/',
          },
        }
        out.push(entry)
        p.onServerAvailable?.(entry)
      })
    } catch {}
  })()

  await Promise.all([
    acdnPromise,
    fmftpMultiPromise,
    ...serverDefs.map(async (srv) => {
      try {
        const qs = new URLSearchParams({
          server: srv.id,
          tmdbId: String(p.tmdbId),
          type: p.type,
          s: String(p.season ?? 1),
          e: String(p.episode ?? 1),
        })
        if (p.imdbId) qs.set('imdbId', p.imdbId)
        if (p.title) qs.set('title', p.title)

        const endpoint = srv.provider === 'aws' && awsBase
          ? `${awsBase}/?${qs}`
          : `${base}/api/public/movie-resolve?${qs}`
        const res = await fetch(endpoint, { signal: p.signal })
        if (!res.ok) return
        const data = await res.json()
        if (!data?.ok || !Array.isArray(data.streams) || data.streams.length === 0) return

        const streams: MovieStream[] = data.streams.map((st: any) => {
          const ref = st.headers?.Referer || st.headers?.referer || ''
          const org = st.headers?.Origin || st.headers?.origin || ''
          const isLightspeed = String(st.url || '').includes('lightspeed.st')
          const autoProxy = !st.proxyUrl && isLightspeed
            ? `/api/cj-proxy?url=${encodeURIComponent(st.url)}&referer=${encodeURIComponent(ref || 'https://cinejoy.pk/')}${org ? `&origin=${encodeURIComponent(org)}` : ''}`
            : !st.proxyUrl && ref
              ? `${base}/api/public/proxy?url=${encodeURIComponent(st.url)}&referer=${encodeURIComponent(ref)}${org ? `&origin=${encodeURIComponent(org)}` : ''}`
              : (st.proxyUrl || st.url)
          return {
            quality: st.quality || 'Auto',
            format: st.format || 'hls',
            url: st.url,
            streamUrl: autoProxy,
            proxyStreamUrl: autoProxy,
            rawStreamUrl: st.url,
            downloadUrl: autoProxy,
          }
        })
        const subtitles = (data.subtitles || []).map((sub: any, idx: number) => {
          const sRef = sub.headers?.Referer || sub.headers?.referer || ''
          const sOrg = sub.headers?.Origin || sub.headers?.origin || ''
          const isLightspeedSub = String(sub.url || '').includes('lightspeed.st')
          const subProxy = !sub.proxyUrl && isLightspeedSub
            ? `/api/cj-proxy?url=${encodeURIComponent(sub.url)}&referer=${encodeURIComponent(sRef || 'https://cinejoy.pk/')}${sOrg ? `&origin=${encodeURIComponent(sOrg)}` : ''}`
            : !sub.proxyUrl && sRef
              ? `${base}/api/public/proxy?url=${encodeURIComponent(sub.url)}&referer=${encodeURIComponent(sRef)}${sOrg ? `&origin=${encodeURIComponent(sOrg)}` : ''}`
              : (sub.proxyUrl || sub.url)
          return {
            id: `websub_${srv.id}_${idx}`,
            label: sub.label || sub.language || 'Subtitle',
            language: sub.language || sub.lang || 'en',
            lang: sub.lang || sub.language || 'en',
            url: subProxy,
            source: sub.source || srv.name,
          }
        })

        const entry: WebScannedServer = {
          id: `web:${srv.id}`,
          name: srv.name || srv.id,
          tags: Array.isArray(srv.tags) ? srv.tags : ['Direct'],
          result: {
            success: true,
            server: srv.id,
            subjectId: String(p.tmdbId),
            title: p.title || 'Movie',
            streamUrl: streams[0].proxyStreamUrl || streams[0].url || '',
            proxyStreamUrl: streams[0].proxyStreamUrl || streams[0].url || '',
            rawStreamUrl: streams[0].rawStreamUrl || streams[0].url || '',
            downloadUrl: streams[0].downloadUrl || streams[0].proxyStreamUrl || streams[0].url || '',
            quality: streams[0].quality,
            format: streams[0].format,
            dubs: [],
            streams,
            subtitles,
            referer: `${base}/`,
          },
        }
        if (out.some((e) => e.id === entry.id)) return
        out.push(entry)
        p.onServerAvailable?.(entry)
      } catch {}
    }),
  ])

  return out
}
