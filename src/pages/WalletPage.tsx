import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Coins, Gift, Info, RefreshCw, Sparkles } from 'lucide-react'
import { toast } from '../lib/toast'
import { useAuth } from '../context/AuthContext'
import {
  fetchWalletSummary,
  redeemPromoCode,
  type WalletSummary,
  type WalletTransaction,
} from '../lib/wallet'
import { cn } from '../lib/utils'


export default function WalletPage() {
  const { user, loading: authLoading } = useAuth()
  const [summary, setSummary] = useState<WalletSummary | null>(null)
  const [transactions, setTransactions] = useState<WalletTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
      <main className="m3-page max-w-3xl">
        <div className="rounded-2xl border border-border bg-card p-6 text-center">
          <Coins className="mx-auto size-8 text-muted" />
          <h1 className="mt-3 text-lg font-bold text-foreground">Zenkai Wallet</h1>
          <p className="mt-1 text-sm text-muted">Sign in to view your Zenkai Coins and and redeem promo codes.</p>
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


  return (
    <main className="m3-page max-w-3xl space-y-6">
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
            No transactions yet. Redeem a code to earn Zenkai Coins.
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
