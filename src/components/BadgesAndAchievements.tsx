import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import {
  Award,
  BookOpen,
  Brain,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  Clock,
  Compass,
  Crown,
  Eye,
  Flame,
  Gem,
  Heart,
  Info,
  Lock,
  MessageCircle,
  MessagesSquare,
  Shield,
  Smile,
  Sparkles,
  Star,
  Swords,
  Trophy,
  BadgeCheck,
  X,
  Zap,
} from 'lucide-react'
import {
  MAX_EQUIPPED_BADGES,
  claimAchievement,
  equipBadge,
  fetchBadgeStats,
  fetchCollectionAndAchievements,
  type PublicProfileBadges,
  type ZenkaiAchievement,
  type ZenkaiBadge,
} from '../lib/badges'
import { toast } from '../lib/toast'

function getBadgeIcon(key: string) {
  switch (key.toLowerCase()) {
    case 'architect':
    case 'crown':
      return Crown
    case 'shield':
      return Shield
    case 'verified_trusted':
      return BadgeCheck
    case 'clock':
      return Clock
    case 'flame':
      return Flame
    case 'clapperboard':
      return Clapperboard
    case 'book':
      return BookOpen
    case 'heart':
    case 'hand_heart':
      return Heart
    case 'gem':
      return Gem
    case 'swords':
      return Swords
    case 'brain':
      return Brain
    case 'ghost':
      return Compass
    case 'eye':
      return Eye
    case 'chat':
      return MessageCircle
    case 'smile':
      return Smile
    case 'forum':
      return MessagesSquare
    case 'bolt':
      return Zap
    case 'calendar':
    case 'calendar_heart':
      return Calendar
    case 'star':
      return Star
    case 'medal':
      return Award
    case 'trophy':
      return Trophy
    default:
      return Sparkles
  }
}

export function RarityLabel({ rarity }: { rarity: string }) {
  const tier = rarity.toLowerCase()
  if (tier === 'transcendent' || tier === 'max') {
    return (
      <span className="bg-gradient-to-r from-rose-500 via-amber-300 to-pink-500 bg-[length:200%_auto] animate-pulse bg-clip-text text-xs font-extrabold text-transparent">
        {rarity}
      </span>
    )
  }
  if (tier === 'mythic') {
    return (
      <span className="bg-gradient-to-r from-pink-400 via-purple-400 to-pink-400 animate-pulse bg-clip-text text-xs font-extrabold text-transparent">
        {rarity}
      </span>
    )
  }
  if (tier === 'legendary') {
    return <span className="text-xs font-extrabold text-amber-400 animate-pulse">{rarity}</span>
  }
  const color =
    tier === 'epic'
      ? 'text-purple-400'
      : tier === 'rare'
        ? 'text-sky-400'
        : tier === 'uncommon'
          ? 'text-emerald-400'
          : 'text-zinc-400'
  return <span className={`text-xs font-bold ${color}`}>{rarity}</span>
}

function rarityPriority(rarity: string): number {
  switch (rarity.toLowerCase()) {
    case 'transcendent':
    case 'max':
      return 6
    case 'mythic':
      return 5
    case 'legendary':
      return 4
    case 'epic':
      return 3
    case 'rare':
      return 2
    case 'uncommon':
      return 1
    default:
      return 0
  }
}

export function AnimatedBadgeIcon({
  iconKey,
  colorHex,
  rarity,
  size = 18,
}: {
  iconKey: string
  colorHex: string
  rarity: string
  size?: number
}) {
  const Icon = getBadgeIcon(iconKey)
  const tier = rarity.toLowerCase()
  const isTranscendent = tier === 'transcendent' || tier === 'max'
  const isMythicOrLeg = tier === 'mythic' || tier === 'legendary'
  const isMid = tier === 'epic' || tier === 'rare'
  const color = colorHex || '#FFFFFF'
  const glowRadius = isTranscendent ? 8 : isMythicOrLeg ? 5 : isMid ? 3 : 2

  return (
    <motion.span
      className="inline-flex items-center justify-center"
      animate={
        isTranscendent
          ? { scale: [0.96, 1.09, 0.96], filter: [`drop-shadow(0 0 ${glowRadius}px ${color}88)`, `drop-shadow(0 0 ${glowRadius + 4}px ${color}cc) brightness(1.25)`, `drop-shadow(0 0 ${glowRadius}px ${color}88)`] }
          : isMythicOrLeg
            ? { scale: [0.97, 1.06, 0.97], filter: [`drop-shadow(0 0 ${glowRadius}px ${color}66)`, `drop-shadow(0 0 ${glowRadius + 2}px ${color}aa) brightness(1.15)`, `drop-shadow(0 0 ${glowRadius}px ${color}66)`] }
            : isMid
              ? { scale: [0.98, 1.04, 0.98], filter: [`drop-shadow(0 0 ${glowRadius}px ${color}55)`, `drop-shadow(0 0 ${glowRadius + 1}px ${color}88)`, `drop-shadow(0 0 ${glowRadius}px ${color}55)`] }
              : { scale: [0.98, 1.02, 0.98] }
      }
      transition={{ duration: isTranscendent ? 1.8 : 2.6, repeat: Infinity, ease: 'easeInOut' }}
    >
      <Icon style={{ width: size, height: size, color }} />
    </motion.span>
  )
}

export function ProfileBadgesRow({
  publicBadges,
  onBadgeClick,
}: {
  publicBadges: PublicProfileBadges
  onBadgeClick: (badge: ZenkaiBadge) => void
}) {
  const officials = [...(publicBadges.official_badges || [])].sort((a, b) => rarityPriority(b.rarity) - rarityPriority(a.rarity))
  const equipped = [...(publicBadges.equipped_badges || [])]
    .slice(0, MAX_EQUIPPED_BADGES)
    .sort((a, b) => rarityPriority(b.rarity) - rarityPriority(a.rarity))
  const all = [...officials, ...equipped]
  if (all.length === 0) return null

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
      {all.map((b) => (
        <button
          key={b.id}
          type="button"
          onClick={() => onBadgeClick(b)}
          title={b.name}
          className="inline-flex items-center justify-center p-0.5 transition hover:scale-110 active:scale-95"
        >
          <AnimatedBadgeIcon iconKey={b.icon_key} colorHex={b.color_hex} rarity={b.rarity} size={b.is_staff_only ? 19 : 17} />
        </button>
      ))}
    </span>
  )
}

export function BadgeInfoModal({ badge, onClose }: { badge: ZenkaiBadge; onClose: () => void }) {
  const [holders, setHolders] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    void fetchBadgeStats(badge.id).then((st) => {
      if (alive && st) setHolders(st.holders_count)
    })
    return () => {
      alive = false
    }
  }, [badge.id])

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#09090C] p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-white">Badge Info</span>
          <RarityLabel rarity={badge.rarity} />
        </div>
        <div className="my-5 flex justify-center">
          <AnimatedBadgeIcon iconKey={badge.icon_key} colorHex={badge.color_hex} rarity={badge.rarity} size={42} />
        </div>
        <h3 className="text-xl font-extrabold text-white">{badge.name}</h3>
        <p className="mt-1 text-xs capitalize text-zinc-400">{badge.category.replace(/_/g, ' ')}</p>
        <p className="mt-3 text-sm text-zinc-200">{badge.description}</p>

        <div className="mt-4 space-y-2 rounded-xl bg-[#121216] p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">Rarity</span>
            <RarityLabel rarity={badge.rarity} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">Holders</span>
            <span className="font-semibold text-white">
              {holders === null ? '...' : holders === 0 ? 'No holders yet' : holders === 1 ? '1 user (Exclusive)' : `${holders} users`}
            </span>
          </div>
          {badge.unlocked_at && (
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Unlocked</span>
              <span className="font-semibold text-white">{badge.unlocked_at.slice(0, 10)}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-xl bg-white py-2.5 text-sm font-bold text-black transition hover:opacity-90"
        >
          Close
        </button>
      </div>
    </div>,
    document.body,
  )
}

export function MyCollectionModal({
  userId,
  token,
  onClose,
  onPublicBadgesChanged,
}: {
  userId: string
  token: string
  onClose: () => void
  onPublicBadgesChanged: (pub: PublicProfileBadges) => void
}) {
  const [tab, setTab] = useState<'badges' | 'achievements'>('badges')
  const [loading, setLoading] = useState(true)
  const [badges, setBadges] = useState<ZenkaiBadge[]>([])
  const [achievements, setAchievements] = useState<ZenkaiAchievement[]>([])
  const [selectedBadge, setSelectedBadge] = useState<ZenkaiBadge | null>(null)
  const [selectedAch, setSelectedAch] = useState<ZenkaiAchievement | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function reload() {
    setLoading(true)
    const res = await fetchCollectionAndAchievements(token, userId)
    if (res) {
      setBadges(
        [...res.badges].sort(
          (a, b) =>
            rarityPriority(b.rarity) - rarityPriority(a.rarity) ||
            Number(Boolean(b.is_equipped)) - Number(Boolean(a.is_equipped)) ||
            a.name.localeCompare(b.name),
        ),
      )
      setAchievements(res.achievements)
      onPublicBadgesChanged(res.public_badges)
    }
    setLoading(false)
  }

  useEffect(() => {
    void reload()
  }, [userId])

  const equippedCount = badges.filter((b) => !b.is_staff_only && b.is_equipped).length
  const completedCount = achievements.filter((a) => a.status === 'claimed' || a.status === 'claimable').length

  return createPortal(
    <div className="fixed inset-0 z-[110] flex flex-col bg-black text-white">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-hidden px-4 py-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold">My Collection</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white">
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-3 flex rounded-full bg-[#121216] p-1">
          <button
            type="button"
            onClick={() => setTab('badges')}
            className={`flex-1 rounded-full py-2 text-sm font-bold transition ${tab === 'badges' ? 'bg-white text-black' : 'text-zinc-400'}`}
          >
            Badges
          </button>
          <button
            type="button"
            onClick={() => setTab('achievements')}
            className={`flex-1 rounded-full py-2 text-sm font-bold transition ${tab === 'achievements' ? 'bg-white text-black' : 'text-zinc-400'}`}
          >
            Achievements
          </button>
        </div>

        <p className="mt-2.5 text-xs text-zinc-400">
          Badges are your collection. Achievements are the challenges you complete to earn them.
        </p>

        {loading ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="size-7 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
          </div>
        ) : tab === 'badges' ? (
          <>
            <div className="mt-3 flex items-center justify-between text-xs">
              <span className="text-zinc-400">Equipped slots</span>
              <span className={`font-bold ${equippedCount >= MAX_EQUIPPED_BADGES ? 'text-rose-400' : 'text-white'}`}>
                {equippedCount} / {MAX_EQUIPPED_BADGES}
              </span>
            </div>
            <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto pb-8">
              {badges.map((b) => {
                const lockedOg = Boolean(b.first_month_only && !b.eligible)
                const canInteract = Boolean(b.owned && !b.is_staff_only && !lockedOg)
                return (
                  <div
                    key={b.id}
                    onClick={() => setSelectedBadge(b)}
                    className="flex cursor-pointer items-center gap-3.5 rounded-2xl bg-[#121216] px-4 py-3 transition hover:bg-[#17171D]"
                  >
                    <AnimatedBadgeIcon iconKey={b.icon_key} colorHex={b.color_hex} rarity={b.rarity} size={22} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">{b.name}</span>
                        <RarityLabel rarity={b.rarity} />
                      </div>
                      <p className="truncate text-xs text-zinc-400">{b.description}</p>
                    </div>
                    {b.is_staff_only ? (
                      <span className="text-xs font-bold text-rose-400">Official</span>
                    ) : lockedOg || !b.owned ? (
                      <Lock className="size-4 text-zinc-500" />
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === b.id || !canInteract}
                        onClick={async (e) => {
                          e.stopPropagation()
                          const nextEquip = !b.is_equipped
                          if (nextEquip && equippedCount >= MAX_EQUIPPED_BADGES) {
                            toast('Maximum 5 badges can be equipped', 'error')
                            return
                          }
                          setBusyId(b.id)
                          try {
                            const pub = await equipBadge(token, b.id, nextEquip)
                            onPublicBadgesChanged(pub)
                            await reload()
                          } catch (err: any) {
                            toast(err?.message || 'Failed to update badge', 'error')
                          } finally {
                            setBusyId(null)
                          }
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          b.is_equipped ? 'bg-white text-black' : 'bg-[#23232A] text-white hover:bg-[#2C2C35]'
                        }`}
                      >
                        {busyId === b.id ? '...' : b.is_equipped ? 'Equipped' : 'Equip'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        ) : (
          <>
            <div className="mt-3 rounded-2xl bg-[#121216] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">Achievements</span>
                <span className="text-xs font-bold text-emerald-400">
                  {completedCount} / {achievements.length} completed
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F26]">
                <div
                  className="h-full rounded-full bg-rose-500 transition-all"
                  style={{ width: `${Math.max(2, (completedCount / Math.max(1, achievements.length)) * 100)}%` }}
                />
              </div>
            </div>
            <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto pb-8">
              {achievements.map((a) => {
                const pct = Math.min(100, Math.round((a.progress_value / Math.max(1, a.target_value)) * 100))
                return (
                  <div
                    key={a.id}
                    onClick={() => setSelectedAch(a)}
                    className="cursor-pointer rounded-2xl bg-[#121216] p-3.5 transition hover:bg-[#17171D]"
                  >
                    <div className="flex items-center gap-3">
                      <AnimatedBadgeIcon iconKey={a.icon_key} colorHex={a.color_hex} rarity={a.rarity} size={20} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{a.title}</span>
                          <RarityLabel rarity={a.rarity} />
                          {a.status === 'claimable' && <span className="text-[11px] font-bold text-emerald-400">· Ready to claim</span>}
                        </div>
                        <p className="text-xs text-zinc-400">{a.description}</p>
                      </div>
                      <ChevronRight className="size-4 text-zinc-500" />
                    </div>
                    <div className="mt-2.5 flex justify-between text-[11px] text-zinc-400">
                      <span>
                        {a.progress_value} / {a.target_value} {a.unit_label}
                      </span>
                      <span className="font-bold text-white">{pct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F26]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(2, pct)}%`,
                          backgroundColor: a.status === 'claimed' || a.status === 'claimable' ? '#34D399' : a.color_hex,
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      {selectedBadge && <BadgeInfoModal badge={selectedBadge} onClose={() => setSelectedBadge(null)} />}

      {selectedAch && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setSelectedAch(null)}
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#09090C] p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="text-base font-bold text-white">Achievement Details</span>
              <span className={`text-xs font-bold ${selectedAch.status === 'locked' ? 'text-zinc-400' : 'text-emerald-400'}`}>
                {selectedAch.status === 'claimable' ? 'Completed' : selectedAch.status === 'claimed' ? 'Claimed' : 'Locked'}
              </span>
            </div>
            <div className="my-4 flex flex-col items-center text-center">
              <AnimatedBadgeIcon iconKey={selectedAch.icon_key} colorHex={selectedAch.color_hex} rarity={selectedAch.rarity} size={36} />
              <h3 className="mt-2.5 text-lg font-extrabold text-white">{selectedAch.title}</h3>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400">
                <span>{selectedAch.category}</span>
                <span>·</span>
                <RarityLabel rarity={selectedAch.rarity} />
              </div>
            </div>

            {selectedAch.status === 'locked' ? (
              <div className="space-y-3 text-xs">
                <div>
                  <p className="font-bold text-white">How to unlock</p>
                  <p className="mt-1 text-zinc-300">{selectedAch.how_to_unlock}</p>
                </div>
                <div className="border-t border-white/10 pt-3">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">
                      {selectedAch.progress_value} / {selectedAch.target_value} {selectedAch.unit_label}
                    </span>
                    <span className="font-bold text-white">
                      {Math.min(100, Math.round((selectedAch.progress_value / Math.max(1, selectedAch.target_value)) * 100))}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F26]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(2, Math.min(100, Math.round((selectedAch.progress_value / Math.max(1, selectedAch.target_value)) * 100)))}%`,
                        backgroundColor: selectedAch.color_hex,
                      }}
                    />
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-zinc-400">
                    <Info className="size-3.5 shrink-0" />
                    Complete {Math.max(1, selectedAch.target_value - selectedAch.progress_value)} more {selectedAch.unit_label} to unlock.
                  </p>
                </div>
                <div className="rounded-xl bg-[#1A1A20] py-2.5 text-center font-semibold text-zinc-500">Not yet unlocked</div>
              </div>
            ) : selectedAch.status === 'claimable' ? (
              <div className="space-y-3 text-xs">
                <div className="flex gap-2 rounded-xl bg-emerald-950/60 p-3 text-emerald-300">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <div>
                    <p className="font-bold">Requirement completed</p>
                    <p className="mt-0.5 text-emerald-100/80">{selectedAch.how_to_unlock}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === selectedAch.id}
                  onClick={async () => {
                    setBusyId(selectedAch.id)
                    try {
                      await claimAchievement(token, selectedAch.id)
                      toast(`${selectedAch.title} badge unlocked!`, 'success')
                      setSelectedAch(null)
                      await reload()
                    } catch (err: any) {
                      toast(err?.message || 'Claim failed', 'error')
                    } finally {
                      setBusyId(null)
                    }
                  }}
                  className="w-full rounded-xl bg-white py-2.5 text-sm font-bold text-black transition hover:opacity-90"
                >
                  {busyId === selectedAch.id ? 'Claiming...' : 'Claim Achievement'}
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-2 rounded-xl bg-[#121216] p-3">
                  <CheckCircle2 className="size-4 text-emerald-400" />
                  <div>
                    <p className="font-bold text-white">Achievement completed</p>
                    <p className="text-zinc-400">Claimed: {selectedAch.claimed_at?.slice(0, 10) || 'Collected'}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAch(null)
                    setTab('badges')
                  }}
                  className="w-full rounded-xl bg-rose-500 py-2.5 text-sm font-bold text-white"
                >
                  Manage in Badges
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}
