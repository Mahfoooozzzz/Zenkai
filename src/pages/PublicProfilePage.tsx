import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { UserX, Compass, MessageSquare, Bookmark, Lock, Heart, Flame, Eye, ArrowBigUp, Globe, BadgeCheck, X } from 'lucide-react'
import { fetchPublicProfile, type PublicUserData } from '../lib/profile'
import { commentHref, fetchUserComments, type CommentItem } from '../lib/comments'
import { fetchHubFeed, fetchHubFollowList, fetchHubFollowStatus, fetchHubUserLikes, parseMediaList, toggleHubFollow, type HubPost, type HubPostLiker, type HubUserLikeEntry } from '../lib/hub'
import { useWatchlistPrivacy } from '../lib/watchlistPrivacy'
import { Avatar } from '../components/Avatar'
import { PublicProfileCard } from '../components/PublicProfileCard'
import { useAuth } from '../context/AuthContext'
import { useCustomLists, useList } from '../lib/library'
import { WatchlistPanel } from '../components/WatchlistPanel'
import { CommentRichText } from '../components/CommentsSection'
import { cn } from '../lib/utils'

export default function PublicProfilePage() {
  const { username } = useParams<{ username: string }>()
  const { user, username: authUsername } = useAuth()
  const selfList = useList()
  const selfLists = useCustomLists()
  const privacy = useWatchlistPrivacy(user?.id)

  const [loading, setLoading] = useState(true)
  const [userData, setUserData] = useState<PublicUserData | null>(null)
  const [userComments, setUserComments] = useState<CommentItem[]>([])
  const [userPosts, setUserPosts] = useState<HubPost[]>([])
  const [followState, setFollowState] = useState<{ followers_count: number; following_count: number; following: boolean }>({
    followers_count: 0,
    following_count: 0,
    following: false,
  })
  const [profileTab, setProfileTab] = useState<'activity' | 'watchlist'>('activity')
  const [socialModal, setSocialModal] = useState<{ kind: 'followers' | 'following' | 'likes'; title: string } | null>(null)
  const [socialLoading, setSocialLoading] = useState(false)
  const [followUsers, setFollowUsers] = useState<HubPostLiker[]>([])
  const [userLikes, setUserLikes] = useState<HubUserLikeEntry[]>([])

  function openSocialModal(kind: 'followers' | 'following' | 'likes') {
    const uid = userData?.id
    if (!uid || uid === 'local') return
    setSocialModal({
      kind,
      title: kind === 'followers' ? 'Followers' : kind === 'following' ? 'Following' : 'Likes received',
    })
    setSocialLoading(true)
    setFollowUsers([])
    setUserLikes([])
    if (kind === 'likes') {
      void fetchHubUserLikes(uid).then((list) => {
        setUserLikes(list)
        setSocialLoading(false)
      })
    } else {
      void fetchHubFollowList(uid, kind).then((list) => {
        setFollowUsers(list)
        setSocialLoading(false)
      })
    }
  }

  useEffect(() => {
    if (!username) {
      setLoading(false)
      return
    }

    let alive = true
    setLoading(true)

    const isZenkaBot = username.toLowerCase() === 'zenka' || username.toLowerCase() === 'zenka-ai'
    const profileLoader = isZenkaBot
      ? fetch('https://zenkai-chat-worker.alammahfooz9276.workers.dev/api/ai/profile')
          .then((r) => (r.ok ? r.json() : null))
          .then((j: any) => {
            const p = j?.profile
            if (!p) return null
            return {
              id: 'zenka-ai',
              username: p.username || 'zenka',
              profile: {
                name: p.display_name || 'Zenka AI',
                bio: `${p.bio || ''}${Array.isArray(p.badges) && p.badges.length ? `\n\nBadges: ${p.badges.join(' · ')}` : ''}`,
                avatar: p.avatar_url || null,
                banner: p.banner_url || null,
                frame: p.frame || null,
                nameColor: p.name_color || null,
                verified: true,
              },
              level: { level: p.level || 99, exp: 99999, streak: 99 },
              watchlist: [],
            } as unknown as PublicUserData
          })
          .catch(() => null)
      : fetchPublicProfile(username)

    profileLoader
      .then((data) => {
        if (!alive) return
        setUserData(data)
        if (data) {
          document.title = `${data.profile.name || data.username} (@${data.username}) — Zenkai`
          const uid = data.id && data.id !== 'local' ? data.id : null
          void fetchUserComments({ uid, uname: data.username }).then((c) => {
            if (alive) setUserComments(c)
          })
          if (uid) {
            void fetchHubFeed({ uid, sort: 'latest', limit: 30 }).then((res) => {
              if (alive) setUserPosts(res.posts)
            })
            void fetchHubFollowStatus(uid).then((st) => {
              if (alive) setFollowState(st)
            })
          } else {
            setUserPosts([])
          }
        } else {
          document.title = `@${username} Not Found — Zenkai`
        }
      })
      .finally(() => {
        if (alive) setLoading(false)
      })

    return () => {
      alive = false
    }
  }, [username])

  const isSelf =
    !!authUsername &&
    !!username &&
    authUsername.toLowerCase() === username.toLowerCase()

  const activeWatchlist = (isSelf ? (selfList.length > 0 ? selfList : userData?.watchlist) : userData?.watchlist) || []

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 pb-28 pt-6 sm:px-6 sm:pt-8 md:pt-10">
      {/* Loading Skeleton */}
      {loading ? (
        <div className="pb-8 border-b border-border/40">
          <div className="relative pt-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 sm:gap-6">
              <div className="skeleton size-24 shrink-0 rounded-full" />
              <div className="space-y-2 flex-1 pb-2">
                <div className="skeleton h-7 w-48 rounded-xl" />
                <div className="skeleton h-4 w-28 rounded-lg" />
                <div className="skeleton h-4 w-64 rounded-lg" />
              </div>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3 max-w-sm sm:ml-auto">
              <div className="skeleton h-14 rounded-2xl" />
              <div className="skeleton h-14 rounded-2xl" />
              <div className="skeleton h-14 rounded-2xl" />
            </div>
          </div>
        </div>
      ) : userData ? (
        <div className="space-y-6">
              {/* Public Profile Card */}
              <PublicProfileCard data={userData} isSelf={isSelf} watchlist={activeWatchlist} />

              {/* Follow & Followers Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card-2/40 px-4 py-2.5">
                <div className="flex items-center gap-4 text-xs">
                  <button
                    type="button"
                    onClick={() => openSocialModal('followers')}
                    className="transition hover:underline"
                  >
                    <strong className="text-foreground">{followState.followers_count}</strong>{' '}
                    <span className="text-muted">Followers</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSocialModal('following')}
                    className="transition hover:underline"
                  >
                    <strong className="text-foreground">{followState.following_count}</strong>{' '}
                    <span className="text-muted">Following</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSocialModal('likes')}
                    className="inline-flex items-center gap-1 transition hover:underline"
                  >
                    <Heart className="size-3 text-rose-400" />
                    <strong className="text-foreground">{userPosts.reduce((acc, p) => acc + (p.score || 0), 0)}</strong>{' '}
                    <span className="text-muted">Likes</span>
                  </button>
                </div>
                {!isSelf && userData.id && userData.id !== 'local' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const prev = followState
                      setFollowState((s) => ({
                        ...s,
                        following: !s.following,
                        followers_count: Math.max(0, s.followers_count + (s.following ? -1 : 1)),
                      }))
                      const targetId = userData.id
                      if (!targetId) return
                      const res = await toggleHubFollow(targetId)
                      if (!res) setFollowState(prev)
                    }}
                    className={cn(
                      'rounded-full px-4 py-1.5 text-xs font-bold transition active:scale-95',
                      followState.following
                        ? 'bg-card-2 text-muted hover:text-foreground'
                        : 'bg-foreground text-background hover:opacity-90',
                    )}
                  >
                    {followState.following ? 'Following' : 'Follow'}
                  </button>
                )}
              </div>

              {/* Two-sided Profile Tabs: Activity (Posts & Comments) | Watchlist & Watching */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
                <div className="flex items-center gap-1 rounded-full border border-border bg-card p-1">
                  <button
                    type="button"
                    onClick={() => setProfileTab('activity')}
                    className={cn(
                      'flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition',
                      profileTab === 'activity' ? 'bg-accent text-accent-fg' : 'text-muted hover:text-foreground',
                    )}
                  >
                    <Flame className="size-3.5 shrink-0" />
                    Posts &amp; Comments ({userPosts.length + userComments.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setProfileTab('watchlist')}
                    className={cn(
                      'flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition',
                      profileTab === 'watchlist' ? 'bg-accent text-accent-fg' : 'text-muted hover:text-foreground',
                    )}
                  >
                    <Bookmark className="size-3.5 shrink-0" />
                    Watchlist &amp; Watching ({userData.watchlistPrivate && !isSelf ? 'Private' : activeWatchlist.length})
                  </button>
                </div>

                {isSelf && (
                  <button
                    type="button"
                    disabled={privacy.busy}
                    onClick={() => void privacy.set(!privacy.priv)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card-2 px-3 py-1.5 text-xs font-semibold text-muted transition hover:text-foreground disabled:opacity-50"
                    title="Toggle whether visitors can see your Watchlist & Watching info"
                  >
                    {privacy.priv ? <Lock className="size-3.5 text-amber-400" /> : <Globe className="size-3.5 text-emerald-400" />}
                    <span>Watchlist: {privacy.priv ? 'Private' : 'Public'}</span>
                  </button>
                )}
              </div>

              {profileTab === 'watchlist' ? (
                <section className="space-y-4" aria-label="User Watchlist">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Bookmark className="size-5 text-foreground" />
                      <h2 className="font-display text-xl font-bold tracking-tight text-foreground">Watchlist &amp; Watching</h2>
                    </div>
                    <span className="font-mono text-xs text-muted">
                      {userData.watchlistPrivate && !isSelf ? 'Private' : `${activeWatchlist.length} anime`}
                    </span>
                  </div>
                  {(isSelf ? privacy.priv : userData.watchlistPrivate) && !isSelf ? (
                    <div className="grid place-items-center rounded-3xl border border-dashed border-border px-6 py-14 text-center">
                      <Lock className="size-9 text-muted/70" />
                      <p className="mt-3 text-sm font-semibold">This watchlist is private</p>
                      <p className="mt-1 max-w-xs text-xs text-muted">@{userData.username} chose to keep their list to themselves.</p>
                    </div>
                  ) : (
                    <>
                      {(isSelf ? privacy.priv : userData.watchlistPrivate) && isSelf && (
                        <p className="flex items-center gap-1.5 text-xs text-muted">
                          <Lock className="size-3.5" /> Private: only you can see this list.
                        </p>
                      )}
                      <WatchlistPanel
                        items={activeWatchlist}
                        lists={isSelf && selfLists.length ? selfLists : userData.customLists || []}
                        emptyTitle={`@${userData.username} hasn’t added any anime to their public watchlist yet.`}
                      />
                    </>
                  )}
                </section>
              ) : (
                <div className="space-y-6">
                  {/* User Hub Posts */}
                  <section className="space-y-3" aria-label="User Hub Posts">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <Flame className="size-5 text-foreground" />
                        <h2 className="font-display text-xl font-bold tracking-tight text-foreground">Hub Posts</h2>
                      </div>
                      <span className="font-mono text-xs text-muted">{userPosts.length}</span>
                    </div>
                    {userPosts.length === 0 ? (
                      <p className="rounded-2xl border border-border/60 bg-card-2/40 px-4 py-6 text-center text-xs text-muted">
                        No Hub posts yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {userPosts.map((p) => {
                          const media = parseMediaList(p.media_json)
                          return (
                            <Link
                              key={p.id}
                              to={`/hub?post=${p.id}`}
                              className="flex items-start gap-3 rounded-2xl border border-border/70 bg-card-2/50 p-3.5 transition hover:border-accent/40"
                            >
                              {media[0] && (
                                <img src={media[0]} alt="" loading="lazy" className="size-16 shrink-0 rounded-xl object-cover" />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent">{p.tag}</span>
                                  <span className="shrink-0 text-[11px] text-muted">{new Date(p.ts).toLocaleDateString()}</span>
                                </div>
                                <p className="mt-1 truncate text-sm font-bold text-foreground">{p.title}</p>
                                {p.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{p.body}</p>}
                                <div className="mt-2 flex items-center gap-4 text-[11px] text-muted">
                                  <span className="inline-flex items-center gap-1">
                                    <ArrowBigUp className="size-3.5 text-accent" />
                                    {p.score}
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <Eye className="size-3.5" />
                                    {p.views}
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <MessageSquare className="size-3.5" />
                                    {p.comments_count}
                                  </span>
                                </div>
                              </div>
                            </Link>
                          )
                        })}
                      </div>
                    )}
                  </section>

                  {/* User Comments */}
                  <section className="space-y-3" aria-label="User Comments">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <MessageSquare className="size-5 text-foreground" />
                        <h2 className="font-display text-xl font-bold tracking-tight text-foreground">Comments</h2>
                      </div>
                      <span className="font-mono text-xs text-muted">{userComments.length}</span>
                    </div>
                    {userComments.length === 0 ? (
                      <p className="rounded-2xl border border-border/60 bg-card-2/40 px-4 py-6 text-center text-xs text-muted">
                        No comments yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {userComments.map((c) => {
                          const href = commentHref(c)
                          return (
                            <Link
                              key={c.id}
                              to={href}
                              className="flex items-start gap-3 rounded-2xl border border-border/70 bg-card-2/50 p-3 transition hover:border-accent/40"
                            >
                              {c.target_poster && (
                                <img src={c.target_poster} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded-lg object-cover" />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate text-xs font-bold text-accent">{c.target_title || c.target_id}</span>
                                  <span className="shrink-0 text-[11px] text-muted">
                                    {new Date(c.ts).toLocaleDateString()}
                                  </span>
                                </div>
                                <div className="mt-1">
                                  <CommentRichText text={c.body} compact />
                                </div>
                                <div className="mt-1 flex items-center gap-1 text-[11px] text-muted">
                                  <Heart className="size-3 text-rose-400" />
                                  <span>{c.likes}</span>
                                </div>
                              </div>
                            </Link>
                          )
                        })}
                      </div>
                    )}
                  </section>
                </div>
              )}
        </div>
      ) : (
        /* Not Found Fallback */
        <div className="rounded-3xl border border-border bg-card/60 p-8 text-center sm:p-12 shadow-xl">
          <div className="mx-auto grid size-16 place-items-center rounded-3xl bg-card-2 text-muted">
            <UserX className="size-8" />
          </div>
          <h2 className="mt-4 font-display text-2xl font-bold">Otaku Not Found</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            We couldn’t find an active user with the handle{' '}
            <span className="font-semibold text-foreground">@{username}</span>. They may not have signed in yet or might have changed their username.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/hub?tab=community"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-bold text-accent-fg transition hover:brightness-110 active:scale-95"
            >
              <MessageSquare className="size-4" />
              <span>Community Lounge</span>
            </Link>
            <Link
              to="/home"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground transition hover:border-accent hover:text-accent active:scale-95"
            >
              <Compass className="size-4" />
              <span>Explore Zenkai</span>
            </Link>
          </div>
        </div>
      )}

      {socialModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSocialModal(null)}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-border bg-[#0D0E13] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-foreground">{socialModal.title}</h4>
              <button type="button" onClick={() => setSocialModal(null)} className="text-muted hover:text-foreground">
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
              {socialLoading ? (
                <p className="py-6 text-center text-xs text-muted">Loading…</p>
              ) : socialModal.kind === 'likes' ? (
                userLikes.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted">No likes yet.</p>
                ) : (
                  userLikes.map((item, i) => (
                    <div key={`${item.uid}_${item.post_id}_${i}`} className="flex items-center gap-2.5 rounded-xl p-2 hover:bg-card-2">
                      <Link
                        to={`/u/${encodeURIComponent(item.uname || item.uid)}`}
                        onClick={() => setSocialModal(null)}
                        className="flex min-w-0 flex-1 items-center gap-2.5"
                      >
                        <Avatar src={item.avatar} name={item.dname} size={30} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span className="truncate text-xs font-bold text-foreground">{item.dname}</span>
                            {item.verified && <BadgeCheck className="size-3 shrink-0 text-sky-400" />}
                          </div>
                          <p className="truncate text-[11px] text-muted">liked &ldquo;{item.post_title}&rdquo;</p>
                        </div>
                      </Link>
                      <Link
                        to={`/hub?post=${item.post_id}`}
                        onClick={() => setSocialModal(null)}
                        className="shrink-0 rounded-full bg-foreground/10 px-2.5 py-1 text-[10px] font-semibold text-foreground hover:bg-foreground/20"
                      >
                        View
                      </Link>
                    </div>
                  ))
                )
              ) : followUsers.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted">Nobody here yet.</p>
              ) : (
                followUsers.map((u) => (
                  <Link
                    key={u.uid}
                    to={`/u/${encodeURIComponent(u.uname || u.uid)}`}
                    onClick={() => setSocialModal(null)}
                    className="flex items-center gap-2.5 rounded-xl p-2 transition hover:bg-card-2"
                  >
                    <Avatar src={u.avatar} name={u.dname} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-sm font-bold text-foreground">{u.dname}</span>
                        {u.verified && <BadgeCheck className="size-3.5 shrink-0 text-sky-400" />}
                        <span className="rounded-full bg-foreground/10 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                          Lv {u.lvl}
                        </span>
                      </div>
                      {u.uname && <p className="text-[11px] text-muted">@{u.uname}</p>}
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
