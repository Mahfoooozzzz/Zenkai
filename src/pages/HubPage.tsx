import { NewYear } from '../components/NewYear'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BadgeCheck, Film, Hash, Heart, ImagePlus, MessageCircle, PenLine, Plus, Search, X } from 'lucide-react'
import { lazyRetry as lazy } from '../lib/lazyRetry'
import { useAuth } from '../context/AuthContext'
import { awardHubPostXp } from '../lib/ascension/ascensionStore'
import { useProfile } from '../lib/profile'
import { Avatar } from '../components/Avatar'
import { UserName } from '../components/UserName'
import { Leaderboard } from '../components/Leaderboard'
import { Composer } from '../components/hub/Composer'
import { MomentsFeed } from '../components/hub/MomentsFeed'
import { PostCard } from '../components/hub/PostCard'
import { canViewNsfw } from '../lib/ageGate'
import { Button } from '../components/ui/button'
import { ConfirmDialog } from '../components/ui/alert-dialog'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import {
  deleteHubPost,
  fetchHubAuthorStats,
  fetchHubBookmarks,
  fetchHubFeed,
  fetchHubPost,
  fetchHubPostLikes,
  recordHubViews,
  reportHubTarget,
  searchHubUsers,
  toggleHubBookmark,
  toggleHubFollow,
  toggleHubPostPin,
  updateHubPost,
  voteHubPost,
  type HubAuthorStats,
  type HubPost,
  type HubPostLiker,
  type HubUserSearchResult,
} from '../lib/hub'
import { toast } from '../lib/toast'

const CommunityPage = lazy(() => import('./CommunityPage'))

type Sort = 'hot' | 'latest' | 'top' | 'following' | 'saved'
const SORTS: { id: Sort; label: string }[] = [
  { id: 'hot', label: 'Hot' },
  { id: 'latest', label: 'Latest' },
  { id: 'top', label: 'Top' },
  { id: 'following', label: 'Following' },
  { id: 'saved', label: 'Saved' },
]

function FeedSkeleton() {
  return (
    <div aria-label="Loading posts">
      {[0, 1, 2].map((n) => (
        <div key={n} className="flex gap-3 border-b border-border/60 px-4 py-4 sm:px-5">
          <div className="skeleton size-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2.5 pt-1">
            <div className="skeleton h-3.5 w-1/3 rounded" />
            <div className="skeleton h-4 w-3/4 rounded" />
            <div className="skeleton h-3.5 w-full rounded" />
            <div className="skeleton h-40 w-full rounded-2xl" />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function HubPage() {
  const { user, username, signInWithGoogle } = useAuth()
  const profile = useProfile()
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab')
  const tab: 'posts' | 'moments' | 'chat' = rawTab === 'community' ? 'chat' : rawTab === 'moments' ? 'moments' : 'posts'
  const focusPostId = Number(params.get('post') || 0) || null

  const [sort, setSort] = useState<Sort>(params.get('tab') === 'saved' ? 'saved' : 'hot')
  const [query, setQuery] = useState('')
  const [posts, setPosts] = useState<HubPost[]>([])
  const [myVotes, setMyVotes] = useState<Record<string, number>>({})
  const [saved, setSaved] = useState<Set<number>>(new Set())
  const [following, setFollowing] = useState<Set<string>>(new Set())
  const [people, setPeople] = useState<HubUserSearchResult[]>([])
  const [loading, setLoading] = useState(true)
  const [openComments, setOpenComments] = useState<Record<number, boolean>>({})
  const [composer, setComposer] = useState(false)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [likesFor, setLikesFor] = useState<number | null>(null)
  const [likers, setLikers] = useState<HubPostLiker[] | null>(null)
  const [stats, setStats] = useState<HubAuthorStats | null>(null)
  const [isVerified, setIsVerified] = useState(false)

  useEffect(() => {
    let alive = true
    if (!user?.id) {
      setIsVerified(false)
      return
    }
    void import('../lib/supabase').then(({ supabase }) =>
      supabase
        .from('profiles')
        .select('is_verified')
        .eq('id', user.id)
        .maybeSingle()
        .then(({ data }) => {
          if (alive) setIsVerified(Boolean(data?.is_verified))
        }),
    )
    return () => {
      alive = false
    }
  }, [user?.id])

  const me = { name: profile.name || username || 'You', avatar: profile.avatar ?? null, frame: profile.frame ?? null }

  const setTab = (next: 'posts' | 'moments' | 'chat') =>
    setParams(next === 'chat' ? { tab: 'community' } : next === 'moments' ? { tab: 'moments' } : {}, { replace: true })
  const needAuth = () => {
    void signInWithGoogle()
    return false
  }

  /* ---------------------------------------------------------------- feed */
  const loadSeq = useRef(0)
  const loadFeed = useCallback(async () => {
    const seq = ++loadSeq.current
    setLoading(true)
    try {
      if (sort === 'saved') {
        const list = await fetchHubBookmarks()
        if (seq !== loadSeq.current) return
        setPosts(list)
        setSaved(new Set(list.map((p) => p.id)))
        return
      }
      const res = await fetchHubFeed({ sort, q: query.trim() || undefined, limit: 25, nsfw: canViewNsfw(user) })
      let list = res.posts
      const votes = { ...res.myVotes }
      const bms = new Set(res.myBookmarks)
      const fol = new Set(res.followingUids)
      if (focusPostId) {
        const hit = list.find((p) => p.id === focusPostId)
        if (hit) list = [hit, ...list.filter((p) => p.id !== focusPostId)]
        else {
          const one = await fetchHubPost(focusPostId)
          if (one) {
            list = [one.post, ...list]
            votes[String(one.post.id)] = one.myVote
            if (one.saved) bms.add(one.post.id)
            if (one.following) fol.add(one.post.uid)
          }
        }
      }
      if (seq !== loadSeq.current) return
      setPosts(list)
      setMyVotes(votes)
      setSaved(bms)
      setFollowing(fol)
    } finally {
      if (seq === loadSeq.current) setLoading(false)
    }
  }, [sort, query, focusPostId])

  const lastLoadedKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (tab !== 'posts') return
    const key = `${sort}:${query}:${focusPostId ?? ''}`
    if (lastLoadedKeyRef.current === key && posts.length > 0) return
    const t = window.setTimeout(() => {
      lastLoadedKeyRef.current = key
      void loadFeed()
    }, query ? 250 : 0)
    return () => window.clearTimeout(t)
  }, [tab, loadFeed, query, sort, focusPostId, posts.length])

  useEffect(() => {
    const onNsfw = () => { if (tab === 'posts') void loadFeed() }
    window.addEventListener('zk:nsfw_changed', onNsfw)
    return () => window.removeEventListener('zk:nsfw_changed', onNsfw)
  }, [tab, loadFeed])

  // A shared link (?post=ID): open its comments and bring it into view.
  useEffect(() => {
    if (focusPostId) setOpenComments((p) => ({ ...p, [focusPostId]: true }))
  }, [focusPostId])
  useEffect(() => {
    if (loading || !focusPostId) return
    document.getElementById(`post-${focusPostId}`)?.scrollIntoView({ block: 'start' })
  }, [loading, focusPostId])

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) return void setPeople([])
    let alive = true
    const t = window.setTimeout(() => void searchHubUsers(q).then((r) => alive && setPeople(r)), 280)
    return () => {
      alive = false
      window.clearTimeout(t)
    }
  }, [query])

  useEffect(() => {
    if (user?.id) void fetchHubAuthorStats(user.id).then(setStats)
    else setStats(null)
  }, [user?.id, posts.length])

  /* ------------------------------------------------------- view counting */
  const pending = useRef<Set<number>>(new Set())
  const flush = useRef<number | null>(null)
  const observe = useCallback((el: HTMLElement | null, id: number) => {
    if (!el) return
    const io = new IntersectionObserver(
      (e) => {
        if (!e[0]?.isIntersecting) return
        io.disconnect()
        pending.current.add(id)
        if (flush.current != null) window.clearTimeout(flush.current)
        flush.current = window.setTimeout(() => {
          const batch = [...pending.current]
          pending.current.clear()
          if (batch.length) void recordHubViews(batch)
        }, 1200)
      },
      { threshold: 0.45 },
    )
    io.observe(el)
  }, [])

  /* -------------------------------------------------------------- actions */
  const onVote = useCallback(
    async (post: HubPost, dir: 1 | -1) => {
      if (!user) return void needAuth()
      const key = String(post.id)
      const prev = myVotes[key] ?? 0
      const next: -1 | 0 | 1 = prev === dir ? 0 : dir
      setMyVotes((v) => ({ ...v, [key]: next }))
      setPosts((l) => l.map((x) => (x.id === post.id ? { ...x, score: x.score + next - prev } : x)))
      if (!(await voteHubPost(post.id, next))) void loadFeed()
    },
    [user, myVotes, loadFeed], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const onSave = useCallback(
    async (post: HubPost) => {
      if (!user) return void needAuth()
      const was = saved.has(post.id)
      setSaved((s) => {
        const n = new Set(s)
        was ? n.delete(post.id) : n.add(post.id)
        return n
      })
      if (was && sort === 'saved') setPosts((l) => l.filter((x) => x.id !== post.id))
      if ((await toggleHubBookmark(post.id)) === null) void loadFeed()
    },
    [user, saved, sort, loadFeed], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const onFollow = useCallback(
    async (uid: string) => {
      if (!user) return void needAuth()
      if (!uid || uid === user.id) return
      const was = following.has(uid)
      setFollowing((s) => {
        const n = new Set(s)
        was ? n.delete(uid) : n.add(uid)
        return n
      })
      if (!(await toggleHubFollow(uid))) void loadFeed()
    },
    [user, following, loadFeed], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const onPin = useCallback(
    async (id: number) => {
      if (!user) return void needAuth()
      const res = await toggleHubPostPin(id)
      if (res === null) {
        toast('Only verified users can pin posts', 'error')
        return
      }
      setPosts((l) => l.map((x) => (x.id === id ? { ...x, is_pinned: res } : x)))
      toast(res ? 'Post pinned' : 'Post unpinned')
      void loadFeed()
    },
    [user, loadFeed], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const onReport = useCallback(
    async (id: number, reason: string) => {
      if (!user) return void needAuth()
      if (await reportHubTarget('post', id, reason)) {
        setPosts((l) => l.filter((x) => x.id !== id))
        toast('Report submitted')
      }
    },
    [user], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const onEditPost = useCallback(
    async (id: number, title: string, body: string) => {
      const updated = await updateHubPost(id, title, body)
      if (!updated) {
        toast('Could not update post', 'error')
        return false
      }
      setPosts((l) => l.map((x) => (x.id === id ? { ...x, title: updated.title, body: updated.body } : x)))
      toast('Post updated')
      return true
    },
    [],
  )

  const toggleComments = useCallback((id: number) => setOpenComments((p) => ({ ...p, [id]: !p[id] })), [])
  const showLikes = useCallback((id: number) => {
    setLikesFor(id)
    setLikers(null)
    void fetchHubPostLikes(id).then(setLikers)
  }, [])

  const openComposer = () => (user ? setComposer(true) : void needAuth())

  /* ---------------------------------------------------------------- render */
  const chat = tab === 'chat'
  return (
    <main className={chat ? 'flex h-[calc(100dvh-8rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full flex-col md:h-dvh' : 'mx-auto w-full max-w-5xl pb-28 md:pb-12'}>
      {/* top bar */}
      <header className="sticky top-14 z-30 shrink-0 border-b border-border/60 bg-background/85 backdrop-blur-xl md:top-0">
        <div className="flex h-12 items-center gap-2 px-2 sm:px-4">
          <h1 className="px-2 font-display text-lg font-black tracking-tight">Hub</h1>
          <Tabs value={tab} onValueChange={(v) => setTab(v as 'posts' | 'moments' | 'chat')} className="min-w-0">
            <TabsList>
              <TabsTrigger value="posts"><PenLine />Posts</TabsTrigger>
              <TabsTrigger value="moments"><Film />Moments</TabsTrigger>
              <TabsTrigger value="chat"><Hash />Chat</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="ml-auto hidden sm:block">
            <Button variant="accent" size="md" onClick={openComposer}>
              <Plus /> Post
            </Button>
          </div>
        </div>
      </header>

      {tab === 'posts' && <NewYear compact note="Leave a wish for the community." action={<Button variant="accent" size="md" className="relative" onClick={openComposer}>Post a wish</Button>} />}

      {chat ? (
        <div className="min-h-0 flex-1">
          <Suspense fallback={<p className="p-8 text-center text-sm text-muted">Loading chat…</p>}>
            <CommunityPage embedded />
          </Suspense>
        </div>
      ) : tab === 'moments' ? (
        <MomentsFeed onNeedAuth={() => void needAuth()} />
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_19rem]">
          {/* ------------------------------------------------ feed column */}
          <section className="min-w-0 lg:border-r lg:border-border/60">
            {/* composer row */}
            <button type="button" onClick={openComposer} className="flex w-full items-center gap-3 border-b border-border/60 px-4 py-3.5 text-left transition-colors hover:bg-foreground/[0.03] sm:px-5">
              <Avatar src={me.avatar} frame={me.frame} name={me.name} size={40} />
              <span className="flex-1 text-[15px] text-muted">Share something with the community…</span>
              <ImagePlus className="size-5 text-accent" />
            </button>

            <div className="sticky top-[6.5rem] z-20 border-b border-border/60 bg-background/85 backdrop-blur-xl md:top-12">
              <Tabs value={sort} onValueChange={(v) => setSort(v as Sort)}>
                <TabsList className="px-2">
                  {SORTS.map((s) => (
                    <TabsTrigger key={s.id} value={s.id}>{s.label}</TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>

            {sort !== 'saved' && (
              <div className="border-b border-border/60 px-4 py-2.5 sm:px-5">
                <label className="flex h-9 items-center gap-2 rounded-full bg-foreground/[0.06] px-3.5 text-muted focus-within:text-foreground">
                  <Search className="size-4 shrink-0" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search posts, anime or people" className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted" />
                  {query && (
                    <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
                      <X className="size-4" />
                    </button>
                  )}
                </label>
              </div>
            )}

            {people.length > 0 && (
              <div className="border-b border-border/60 px-2 py-1.5 sm:px-3">
                {people.map((u) => {
                  const name = u.display_name || u.username
                  return (
                    <Link key={u.id} to={`/u/${encodeURIComponent(u.username)}`} className="flex items-center gap-3 rounded-2xl px-2.5 py-2 transition-colors hover:bg-foreground/[0.05]">
                      <Avatar src={u.avatar_url ?? null} frame={u.frame ?? null} name={name} size={36} />
                      <span className="min-w-0 flex-1 text-[13px] leading-tight">
                        <span className="flex items-center gap-1 font-bold">
                          <UserName id={u.id} name={name} />
                          {Boolean(u.is_verified) && <BadgeCheck className="size-3.5 shrink-0 text-sky-400" />}
                        </span>
                        <span className="text-muted">@{u.username} · Lv {u.level || 1}</span>
                      </span>
                    </Link>
                  )
                })}
              </div>
            )}

            {loading ? (
              <FeedSkeleton />
            ) : posts.length === 0 ? (
              <div className="px-6 py-20 text-center">
                <p className="font-display text-lg font-bold">
                  {sort === 'saved' ? 'Nothing saved yet' : sort === 'following' ? 'Follow people to fill this feed' : query ? 'No posts found' : 'No posts yet'}
                </p>
                <p className="mx-auto mt-1 max-w-xs text-[13px] text-muted">
                  {sort === 'saved' ? 'Tap the bookmark on any post to keep it here.' : 'Share art, theories, memes or reviews. Be the first.'}
                </p>
                {sort !== 'saved' && (
                  <Button variant="accent" className="mt-5" onClick={openComposer}>
                    <Plus /> Create a post
                  </Button>
                )}
              </div>
            ) : (
              posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  myVote={myVotes[String(post.id)] ?? 0}
                  saved={saved.has(post.id)}
                  following={following.has(post.uid)}
                  mine={user?.id === post.uid}
                  canPin={isVerified}
                  focused={focusPostId === post.id}
                  commentsOpen={!!openComments[post.id]}
                  onVote={onVote}
                  onSave={onSave}
                  onFollow={onFollow}
                  onPin={onPin}
                  onDelete={setDeleteId}
                  onToggleComments={toggleComments}
                  onShowLikes={showLikes}
                  onReport={onReport}
                  onEdit={onEditPost}
                  observe={observe}
                />
              ))
            )}
          </section>

          {/* -------------------------------------------------- right rail */}
          <aside className="sticky top-12 hidden max-h-[calc(100dvh-3rem)] space-y-7 self-start overflow-y-auto px-5 py-5 lg:block">
            {stats && (
              <section>
                <h3 className="text-[13px] font-bold text-muted">Your Hub</h3>
                <dl className="mt-3 grid grid-cols-3 text-center">
                  {[['Posts', stats.posts_count], ['Likes', stats.total_likes], ['Views', stats.total_views]].map(([k, v], i) => (
                    <div key={k} className={i ? 'border-l border-border/60' : ''}>
                      <dd className="font-display text-xl font-extrabold tabular-nums">{v}</dd>
                      <dt className="text-[11px] text-muted">{k}</dt>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            <section>
              <h3 className="text-[13px] font-bold text-muted">Live chat</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">#general, #episode-talk, #suggestions and #bugs are open right now.</p>
              <Button variant="ghost" size="sm" className="-ml-3 mt-1 text-accent" onClick={() => setTab('chat')}>
                <MessageCircle /> Open chat
              </Button>
            </section>
            <section>
              <h3 className="mb-1 text-[13px] font-bold text-muted">Top hunters</h3>
              <Leaderboard limit={5} className="-mx-3" />
              <Link to="/ranking" className="mt-1 block text-[13px] font-semibold text-accent hover:underline">See full ranking</Link>
            </section>
          </aside>
        </div>
      )}

      {/* mobile create button */}
      {!chat && (
        <Button variant="accent" size="icon" aria-label="Create post" onClick={openComposer} className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 size-12 shadow-xl shadow-black/40 sm:hidden [&_svg]:size-6">
          <Plus />
        </Button>
      )}

      <Composer
        open={composer}
        onOpenChange={setComposer}
        me={me}
        onPublished={(p) => {
          void awardHubPostXp(p.id, p.title)
          toast('Posted to the Hub')
          if (sort === 'saved') setSort('latest')
          else void loadFeed()
        }}
      />

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(v) => !v && setDeleteId(null)}
        title="Delete this post?"
        description="It will be removed for everyone, along with its comments."
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          const id = deleteId
          setDeleteId(null)
          if (id == null) return
          void deleteHubPost(id).then((ok) => {
            if (ok) {
              setPosts((p) => p.filter((x) => x.id !== id))
              toast('Post deleted')
            } else toast('Could not delete post', 'error')
          })
        }}
      />

      <Dialog open={likesFor !== null} onOpenChange={(v) => !v && setLikesFor(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Liked by</DialogTitle>
          </DialogHeader>
          <div className="max-h-[60dvh] overflow-y-auto px-2 pb-4">
            {likers === null ? (
              <p className="py-8 text-center text-[13px] text-muted">Loading…</p>
            ) : likers.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-muted">No likes yet.</p>
            ) : (
              likers.map((l) => (
                <Link key={l.uid} to={`/u/${encodeURIComponent(l.uname || l.uid)}`} onClick={() => setLikesFor(null)} className="flex items-center gap-3 rounded-2xl px-3 py-2 transition-colors hover:bg-foreground/[0.05]">
                  <Avatar src={l.avatar} name={l.dname} size={36} />
                  <span className="min-w-0 flex-1 text-[13px] leading-tight">
                    <span className="flex items-center gap-1 font-bold">
                      <span className="truncate">{l.dname}</span>
                      {l.verified && <BadgeCheck className="size-3.5 shrink-0 text-sky-400" />}
                    </span>
                    {l.uname && <span className="text-muted">@{l.uname}</span>}
                  </span>
                  <Heart className="size-4 fill-rose-500 text-rose-500" />
                </Link>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </main>
  )
}
