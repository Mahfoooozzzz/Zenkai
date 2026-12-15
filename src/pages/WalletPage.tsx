import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Coins, ExternalLink, Gift, Info, PlayCircle, RefreshCw, Sparkles } from 'lucide-react'
import { toast } from '../lib/toast'
import { useAuth } from '../context/AuthContext'
import {
  claimMonetagAdReward,
  fetchWalletSummary,
  MONETAG_DIRECT_URL,
  redeemPromoCode,
  type WalletSummary,
  type WalletTransaction,
} from '../lib/wallet'
import { cn } from '../lib/utils'

const AD_WATCH_SECONDS = 15

export default function WalletPage() {
  const { user, loading: authLoading } = useAuth()
  const [summary, setSummary] = useState<WalletSummary | null>(null)
  const [transactions, setTransactions] = useState<WalletTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Monetag direct ad state
  const [adTimer, setAdTimer] = useState<number | null>(null)
  const [claimingAd, setClaimingAd] = useState(false)

  // Redeem code state
  const [codeInput, setCodeInput] = useState('')
  const [redeeming, setRedeeming] = useState(false)
  const [redeemMsg, setRedeemMsg] = useState<{ text: string; isError: boolean } | null>(null)

  const loadWallet = async (append = false) => {
    if (!user) {
      setLoading(false)
      return
    }
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError(null)
    try {
      const offset = append ? transactions.length : 0
      const res = await fetchWalletSummary(25, offset)
      setSummary(res)
      if (append) {
        const seen = new Set(transactions.map((t) => t.id))
        setTransactions((prev) => [...prev, ...res.transactions.filter((t: WalletTransaction) => !seen.has(t.id))])
      } else {
        setTransactions(res.transactions)
      }
      setHasMore(res.transactions.length >= 25)
    } catch (e: any) {
      setError(e?.message || 'Failed to load wallet')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    if (!authLoading) void loadWallet(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, authLoading])

  useEffect(() => {
    if (adTimer === null || adTimer <= 0) return
    const t = window.setTimeout(() => setAdTimer((prev) => (prev !== null ? prev - 1 : null)), 1000)
    return () => window.clearTimeout(t)
  }, [adTimer])

  const startMonetagAd = () => {
    window.open(MONETAG_DIRECT_URL, '_blank', 'noopener,noreferrer')
    setAdTimer(AD_WATCH_SECONDS)
  }

  const handleClaimAd = async () => {
    if (claimingAd) return
    setClaimingAd(true)
    try {
      const rewardId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random()}`
      const res = await claimMonetagAdReward(rewardId)
      setAdTimer(null)
      toast(res.credited ? `+${res.reward_amount} ZC credited!` : 'Reward processed')
      await loadWallet(false)
    } catch (e: any) {
      toast(e?.message || 'Failed to claim reward', 'error')
    } finally {
      setClaimingAd(false)
    }
  }

  const handleRedeem = async () => {
    if (redeeming || !codeInput.trim()) return
    setRedeeming(true)
    setRedeemMsg(null)
    try {
      const res = await redeemPromoCode(codeInput)
      setCodeInput('')
      const parts: string[] = []
      if (res.coin_amount > 0) parts.push(`+${res.coin_amount} ZC`)
      if (res.cosmetic_name) parts.push(`Unlocked ${res.cosmetic_name}`)
      else if (res.cosmetic_id) parts.push('Unlocked cosmetic')
      const msg = parts.length ? parts.join(' · ') : 'Code redeemed!'
      setRedeemMsg({ text: msg, isError: false })
      toast(msg)
      await loadWallet(false)
    } catch (e: any) {
      const msg = e?.message || 'Invalid or expired redeem code'
      setRedeemMsg({ text: msg, isError: true })
    } finally {
      setRedeeming(false)
    }
  }

  if (!authLoading && !user) {
    return (
      <main className="mx-auto max-w-3xl px-4 pb-24 pt-10">
        <div className="rounded-2xl border border-border bg-card p-6 text-center">
          <Coins className="mx-auto size-8 text-muted" />
          <h1 className="mt-3 text-lg font-bold text-foreground">Zenkai Wallet</h1>
          <p className="mt-1 text-sm text-muted">Sign in to view your Zenkai Coins, watch Monetag ads, and redeem promo codes.</p>
          <Link
            to="/login"
            className="mt-4 inline-flex items-center rounded-full bg-foreground px-5 py-2 text-xs font-bold text-background"
          >
            Sign In
          </Link>
        </div>
      </main>
    )
  }

  const cfg = summary?.config
  const limitReached = cfg ? cfg.today_ad_claims >= cfg.daily_ad_limit : false

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 pb-28 pt-6 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Zenkai Wallet</h1>
          <p className="text-xs text-muted">Earn Zenkai Coins (ZC) & unlock Thread Decorations</p>
        </div>
        <button
          type="button"
          onClick={() => void loadWallet(false)}
          className="grid size-9 place-items-center rounded-full border border-border bg-card text-foreground transition hover:bg-card-2"
          title="Refresh wallet"
        >
          <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
        </button>
      </div>

      {error && !summary && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Balance Card */}
      <section className="rounded-2xl border border-border bg-card p-5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Available Balance</p>
        <div className="mt-2 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full border border-border bg-card-2 font-black text-foreground">
            Z
          </span>
          <span className="text-3xl font-black tracking-tight text-foreground">
            {(summary?.balance ?? 0).toLocaleString()} ZC
          </span>
        </div>
        <Link
          to="/threads"
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-border px-4 py-2.5 text-xs font-bold text-foreground transition hover:bg-card-2"
        >
          <Sparkles className="size-4" />
          Browse Thread Decorations Marketplace
        </Link>
      </section>

      {/* Earn via Monetag Direct */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-foreground">Earn Zenkai Coins</h2>
          {cfg && (
            <span className="text-xs font-semibold text-muted">
              {cfg.today_ad_claims}/{cfg.daily_ad_limit} today
            </span>
          )}
        </div>
        <div className="h-px bg-border" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <PlayCircle className="size-7 shrink-0 text-foreground" />
            <div>
              <p className="text-sm font-bold text-foreground">
                Watch Monetag Ad (+{cfg?.rewarded_ad_amount ?? 20} ZC)
              </p>
              <p className="text-xs text-muted">
                {adTimer === null
                  ? 'Opens Monetag ad in a new tab · Verified server-side'
                  : adTimer > 0
                    ? `Keep the ad open for ${adTimer}s to unlock your reward...`
                    : 'Reward ready — tap Claim to credit your wallet'}
              </p>
            </div>
          </div>

          {adTimer === 0 ? (
            <button
              type="button"
              disabled={claimingAd}
              onClick={() => void handleClaimAd()}
              className="rounded-full bg-foreground px-4 py-2 text-xs font-bold text-background transition disabled:opacity-50"
            >
              {claimingAd ? 'Claiming...' : `Claim +${cfg?.rewarded_ad_amount ?? 20} ZC`}
            </button>
          ) : (
            <button
              type="button"
              disabled={limitReached || (cfg?.rewarded_ads_enabled === false) || (adTimer !== null && adTimer > 0)}
              onClick={startMonetagAd}
              className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-bold text-background transition disabled:opacity-40"
            >
              <span>{adTimer !== null && adTimer > 0 ? `${adTimer}s` : 'Watch Ad'}</span>
              {adTimer === null && <ExternalLink className="size-3.5" />}
            </button>
          )}
        </div>
      </section>

      {/* Redeem Code */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-2">
          <Gift className="size-4 text-foreground" />
          <h2 className="text-sm font-bold text-foreground">Redeem Code</h2>
        </div>
        <p className="text-xs text-muted">Enter a Zenkai promo code to claim Zenkai Coins or exclusive cosmetics.</p>
        <div className="flex gap-2">
          <input
            type="text"
            value={codeInput}
            onChange={(e) => {
              setCodeInput(e.target.value.toUpperCase().slice(0, 32))
              setRedeemMsg(null)
            }}
            placeholder="ENTER CODE"
            className="min-w-0 flex-1 rounded-xl border border-border bg-card-2 px-3.5 py-2.5 text-sm font-semibold text-foreground placeholder:text-muted focus:border-foreground/50 focus:outline-none"
          />
          <button
            type="button"
            disabled={redeeming || !codeInput.trim()}
            onClick={() => void handleRedeem()}
            className="rounded-full bg-foreground px-5 py-2.5 text-xs font-bold text-background transition disabled:opacity-40"
          >
            {redeeming ? '...' : 'Redeem'}
          </button>
        </div>
        {redeemMsg && (
          <p className={cn('text-xs font-medium', redeemMsg.isError ? 'text-rose-400' : 'text-emerald-400')}>
            {redeemMsg.text}
          </p>
        )}
      </section>

      {/* Transaction History */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-foreground">Transaction History</h2>
        {transactions.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-center text-xs text-muted">
            No transactions yet. Watch a Monetag ad or redeem a code to earn Zenkai Coins.
          </div>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {transactions.map((tx) => {
              const positive = tx.amount >= 0
              return (
                <div key={tx.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {tx.description || tx.source.replace(/_/g, ' ')}
                    </p>
                    <p className="text-[11px] text-muted">
                      {new Date(tx.created_at).toLocaleString()} · Balance: {tx.balance_after.toLocaleString()} ZC
                    </p>
                  </div>
                  <span className={cn('shrink-0 text-sm font-bold', positive ? 'text-emerald-400' : 'text-rose-400')}>
                    {positive ? `+${tx.amount}` : tx.amount} ZC
                  </span>
                </div>
              )
            })}
          </div>
        )}
        {hasMore && (
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadWallet(true)}
            className="w-full rounded-xl border border-border bg-card py-2.5 text-xs font-semibold text-foreground hover:bg-card-2"
          >
            {loadingMore ? 'Loading...' : 'Load Older Transactions'}
          </button>
        )}
      </section>

      <div className="flex items-start gap-2.5 text-xs text-muted">
        <Info className="mt-0.5 size-4 shrink-0" />
        <p>
          Zenkai Coins (ZC) are an independent virtual currency synced with your account to unlock Hub Thread Decorations and cosmetics across Android and Web.
        </p>
      </div>
    </main>
  )
}
