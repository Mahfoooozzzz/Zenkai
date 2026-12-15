import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Coins, Lock, RefreshCw } from 'lucide-react'
import { toast } from '../lib/toast'
import { useAuth } from '../context/AuthContext'
import { useProfile } from '../lib/profile'
import { Avatar } from '../components/Avatar'
import { ThreadFrameBox } from '../components/hub/ThreadFrameBox'
import {
  equipThreadDecoration,
  fetchThreadDecorationsBundle,
  fetchWalletSummary,
  purchaseCosmeticItem,
  type CosmeticItem,
} from '../lib/wallet'
import { cn } from '../lib/utils'

export default function ThreadDecorationsPage() {
  const { user, loading: authLoading } = useAuth()
  const me = useProfile()

  const [items, setItems] = useState<CosmeticItem[]>([])
  const [ownedIds, setOwnedIds] = useState<Set<string>>(new Set())
  const [equippedId, setEquippedId] = useState<string | null>(null)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [balance, setBalance] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmItem, setConfirmItem] = useState<CosmeticItem | null>(null)
  const [purchasing, setPurchasing] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [bundle, wallet] = await Promise.all([
        fetchThreadDecorationsBundle(user?.id),
        user ? fetchWalletSummary(1, 0).catch(() => null) : Promise.resolve(null),
      ])
      setItems(bundle.items)
      setOwnedIds(bundle.ownedIds)
      setEquippedId(bundle.equippedThreadFrameId)
      setPreviewId((prev) => prev ?? bundle.equippedThreadFrameId)
      if (wallet) setBalance(wallet.balance)
    } catch (e: any) {
      toast(e?.message || 'Could not load thread decorations', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!authLoading) void loadAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, authLoading])

  // Sorted low-to-high price
  const sortedItems = useMemo(
    () => [...items].sort((a, b) => a.price - b.price || a.name.localeCompare(b.name)),
    [items],
  )

  const activePreviewId = previewId ?? equippedId

  const handleEquip = async (nextId: string | null) => {
    if (!user) {
      toast('Sign in to equip thread decorations', 'error')
      return
    }
    setBusyId(nextId ?? 'none')
    try {
      const updated = await equipThreadDecoration(user.id, nextId)
      setEquippedId(updated)
      setPreviewId(updated)
      toast(updated ? 'Thread decoration equipped' : 'Thread decoration unequipped')
    } catch (e: any) {
      toast(e?.message || 'Failed to equip', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handlePurchase = async () => {
    if (!confirmItem || purchasing) return
    setPurchasing(true)
    try {
      const res = await purchaseCosmeticItem(confirmItem.id)
      setBalance(res.balance)
      setOwnedIds((prev) => new Set([...prev, confirmItem.id]))
      setPreviewId(confirmItem.id)
      toast(`Purchased ${confirmItem.name}!`)
      setConfirmItem(null)
    } catch (e: any) {
      toast(e?.message || 'Purchase failed', 'error')
    } finally {
      setPurchasing(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-4 pb-28 pt-6 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground">Thread Decorations</h1>
          <p className="text-xs text-muted">Tap any frame to preview it live on your Hub posts</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/wallet"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-bold text-foreground hover:bg-card-2"
          >
            <Coins className="size-3.5" />
            <span>{balance.toLocaleString()} ZC</span>
          </Link>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="grid size-9 place-items-center rounded-full border border-border bg-card text-foreground hover:bg-card-2"
            title="Refresh"
          >
            <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Pinned Live Thread Frame Preview */}
      <div className="sticky top-14 z-20 rounded-2xl bg-background/95 py-1 backdrop-blur-sm">
        <ThreadFrameBox decorationId={activePreviewId} className="border-border bg-card">
          <div className="space-y-2 p-4">
            <div className="flex items-center gap-2.5">
              <Avatar src={me.avatar} name={me.name || 'Zenkai'} frame={me.frame} size={36} />
              <div>
                <p className="text-sm font-bold text-white">{me.name || 'Zenkai Hunter'}</p>
                <p className="text-[11px] text-zinc-400">
                  {activePreviewId
                    ? items.find((i) => i.id === activePreviewId)?.name || 'Thread Frame Preview'
                    : 'Default Hub Card'}
                </p>
              </div>
            </div>
            <p className="text-xs text-zinc-300">
              This is how your Zenkai Hub posts will appear in the feed with the selected frame.
            </p>
          </div>
        </ThreadFrameBox>
      </div>

      {equippedId && (
        <button
          type="button"
          disabled={busyId !== null}
          onClick={() => void handleEquip(null)}
          className="flex w-full items-center justify-between rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-muted hover:text-foreground"
        >
          <span>Reset to Default (None)</span>
          <span className="font-bold text-foreground">Unequip</span>
        </button>
      )}

      {/* Uniform Clean Monochrome Item Boxes (sorted low to high) */}
      <div className="space-y-2.5">
        {sortedItems.map((item) => {
          const owned = ownedIds.has(item.id)
          const isEquipped = equippedId === item.id
          const isPreviewing = activePreviewId === item.id
          const isBusy = busyId === item.id

          return (
            <ThreadFrameBox
              key={item.id}
              decorationId={item.id}
              className={cn(
                'cursor-pointer transition',
                isEquipped
                  ? 'ring-2 ring-white'
                  : isPreviewing
                    ? 'ring-1 ring-zinc-400'
                    : '',
              )}
            >
            <div
              onClick={() => setPreviewId(item.id)}
              className="flex items-center justify-between gap-3 p-4"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-white">{item.name}</span>
                  <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                    {item.rarity}
                  </span>
                </div>
                <p className="line-clamp-2 text-xs text-zinc-400">{item.description}</p>
                <p className={cn('text-[11px] font-semibold', owned ? 'text-zinc-200' : 'text-zinc-500')}>
                  {owned
                    ? `Unlocked · ${item.price > 0 ? `${item.price} ZC` : 'Starter'}`
                    : `Locked · ${item.price > 0 ? `${item.price} ZC` : item.unlock_type}`}
                </p>
              </div>

              <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                {!owned && item.unlock_type === 'purchase' && item.price > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewId(item.id)
                      setConfirmItem(item)
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-600 bg-[#18181E] px-3.5 py-1.5 text-xs font-bold text-white hover:border-white"
                  >
                    <span>{item.price} ZC</span>
                  </button>
                ) : !owned ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-500">
                    <Lock className="size-3.5" />
                    Locked
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleEquip(isEquipped ? null : item.id)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition',
                      isEquipped
                        ? 'border border-zinc-600 bg-[#18181E] text-white'
                        : 'bg-white text-black hover:bg-zinc-200',
                    )}
                  >
                    {isEquipped && <Check className="size-3.5" />}
                    <span>{isBusy ? '...' : isEquipped ? 'Equipped' : 'Equip'}</span>
                  </button>
                )}
              </div>
            </div>
            </ThreadFrameBox>
          )
        })}
      </div>

      {/* Purchase Confirmation Modal */}
      {confirmItem && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4" onClick={() => !purchasing && setConfirmItem(null)}>
          <div
            className="w-full max-w-sm space-y-4 rounded-2xl border border-[#27272A] bg-[#121216] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-base font-bold text-white">Confirm Purchase</h3>
              <p className="mt-1 text-sm font-semibold text-white">{confirmItem.name}</p>
              <p className="text-xs text-zinc-400">{confirmItem.rarity} · {confirmItem.description}</p>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-400">Price</span>
                <span className="font-bold text-white">{confirmItem.price} ZC</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Current Balance</span>
                <span className="font-semibold text-white">{balance} ZC</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Remaining Balance</span>
                <span className={cn('font-bold', balance >= confirmItem.price ? 'text-emerald-400' : 'text-rose-400')}>
                  {balance >= confirmItem.price ? `${balance - confirmItem.price} ZC` : 'Insufficient Zenkai Coins'}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={purchasing}
                onClick={() => setConfirmItem(null)}
                className="rounded-full px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white"
              >
                Cancel
              </button>
              {balance >= confirmItem.price ? (
                <button
                  type="button"
                  disabled={purchasing}
                  onClick={() => void handlePurchase()}
                  className="rounded-full bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50"
                >
                  {purchasing ? 'Processing...' : `Purchase (${confirmItem.price} ZC)`}
                </button>
              ) : (
                <Link
                  to="/wallet"
                  className="rounded-full bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200"
                >
                  Open Wallet
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
