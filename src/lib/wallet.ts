import { supabase } from './supabase'


export interface EconomyConfig {
  rewarded_ad_amount: number
  daily_ad_limit: number
  ad_cooldown_seconds: number
  rewarded_ads_enabled: boolean
  today_ad_claims: number
}

export interface WalletTransaction {
  id: string
  transaction_type: 'earn' | 'spend' | 'refund' | 'adjustment'
  amount: number
  balance_before: number
  balance_after: number
  source: string
  reference_id?: string | null
  description?: string | null
  created_at: string
}

export interface WalletSummary {
  balance: number
  updated_at?: string | null
  config: EconomyConfig
  transactions: WalletTransaction[]
}

export interface CosmeticItem {
  id: string
  name: string
  description: string
  category: string
  rarity: string
  asset_key: string
  unlock_type: string
  unlock_requirement: number
  price: number
  is_available: boolean
}

export interface ThreadDecorationsBundle {
  items: CosmeticItem[]
  ownedIds: Set<string>
  equippedThreadFrameId: string | null
}

export async function fetchWalletSummary(limit = 25, offset = 0, userId?: string): Promise<WalletSummary> {
  const uid = userId || (await supabase.auth.getUser()).data.user?.id
  if (!uid) throw new Error('Sign in to view your Zenkai Wallet')
  const { data, error } = await supabase.rpc('get_wallet_summary', {
    p_user_id: uid,
    p_limit: limit,
    p_offset: offset,
  })
  if (error) throw new Error(error.message || 'Failed to load wallet')
  const root = (data ?? {}) as any
  return {
    balance: Number(root.balance ?? 0),
    updated_at: root.updated_at ?? null,
    config: {
      rewarded_ad_amount: Number(root.config?.rewarded_ad_amount ?? 20),
      daily_ad_limit: Number(root.config?.daily_ad_limit ?? 10),
      ad_cooldown_seconds: Number(root.config?.ad_cooldown_seconds ?? 30),
      rewarded_ads_enabled: root.config?.rewarded_ads_enabled !== false,
      today_ad_claims: Number(root.config?.today_ad_claims ?? 0),
    },
    transactions: Array.isArray(root.transactions) ? root.transactions : [],
  }
}


export interface AdRewardClaimResult {
  credited: boolean
  pending_ssv: boolean
  duplicate: boolean
  balance: number
  reward_amount: number
}

export async function claimRewardedAd(
  provider = 'web_uplcm',
  rewardId?: string,
): Promise<AdRewardClaimResult> {
  const rid = rewardId || `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const { data, error } = await supabase.rpc('claim_rewarded_ad', {
    p_provider: provider,
    p_provider_reward_id: rid,
  })
  if (error) throw new Error(error.message || 'Failed to claim ad reward')
  const root = (data ?? {}) as any
  return {
    credited: Boolean(root.credited),
    pending_ssv: Boolean(root.pending_ssv),
    duplicate: Boolean(root.duplicate),
    balance: Number(root.balance ?? 0),
    reward_amount: Number(root.reward_amount ?? 20),
  }
}

export async function redeemPromoCode(code: string): Promise<{
  redeemed: boolean
  code: string
  coin_amount: number
  cosmetic_id?: string | null
  cosmetic_name?: string | null
  balance: number
}> {
  const clean = code.trim()
  if (!clean) throw new Error('Please enter a redeem code')
  const { data, error } = await supabase.rpc('redeem_code', { p_code: clean })
  if (error) throw new Error(error.message || 'Invalid or expired redeem code')
  const root = (data ?? {}) as any
  return {
    redeemed: Boolean(root.redeemed),
    code: String(root.code ?? clean.toUpperCase()),
    coin_amount: Number(root.coin_amount ?? 0),
    cosmetic_id: root.cosmetic_id ?? null,
    cosmetic_name: root.cosmetic_name ?? null,
    balance: Number(root.balance ?? 0),
  }
}

export async function fetchOwnedEffects(userId?: string | null): Promise<Set<string>> {
  const uid = userId || (await supabase.auth.getUser()).data.user?.id
  if (!uid) return new Set()
  const { data } = await supabase.from('user_effects').select('effect_id').eq('user_id', uid)
  const set = new Set<string>()
  if (Array.isArray(data)) {
    for (const row of data as Array<{ effect_id?: string }>) {
      if (row.effect_id) set.add(row.effect_id)
    }
  }
  return set
}

export async function buyCoinEffect(effectId: string): Promise<{ effect_id: string; price: number; balance: number }> {
  const { data, error } = await supabase.rpc('buy_effect', { p_effect: effectId })
  if (error) throw new Error(error.message || 'Purchase failed')
  const root = (data ?? {}) as any
  return {
    effect_id: String(root.effect_id ?? effectId),
    price: Number(root.price ?? 0),
    balance: Number(root.balance ?? 0),
  }
}

export async function fetchThreadDecorationsBundle(userId?: string | null): Promise<ThreadDecorationsBundle> {
  const { data: itemsData, error: itemsErr } = await supabase
    .from('cosmetic_items')
    .select('*')
    .eq('category', 'thread_frame')
    .eq('is_available', true)
    .order('price', { ascending: true })

  if (itemsErr) throw new Error(itemsErr.message || 'Failed to load thread decorations')
  const items = (itemsData ?? []) as CosmeticItem[]

  const ownedIds = new Set<string>()
  let equippedThreadFrameId: string | null = null

  if (userId) {
    const [invRes, custRes] = await Promise.all([
      supabase.from('user_cosmetic_inventory').select('cosmetic_id').eq('user_id', userId),
      supabase.from('user_customization').select('default_thread_frame_id').eq('user_id', userId).maybeSingle(),
    ])
    if (Array.isArray(invRes.data)) {
      for (const row of invRes.data as Array<{ cosmetic_id?: string }>) {
        if (row.cosmetic_id) ownedIds.add(row.cosmetic_id)
      }
    }
    equippedThreadFrameId = (custRes.data as { default_thread_frame_id?: string | null } | null)?.default_thread_frame_id ?? null
  }

  for (const item of items) {
    if (item.unlock_type === 'free') ownedIds.add(item.id)
  }

  return { items, ownedIds, equippedThreadFrameId }
}

export async function purchaseCosmeticItem(cosmeticId: string): Promise<{ balance: number; cosmetic_id: string }> {
  const { data, error } = await supabase.rpc('purchase_cosmetic', { p_cosmetic_id: cosmeticId })
  if (error) throw new Error(error.message || 'Purchase failed')
  const root = (data ?? {}) as any
  return {
    balance: Number(root.balance ?? 0),
    cosmetic_id: String(root.cosmetic_id ?? cosmeticId),
  }
}

export async function equipThreadDecoration(userId: string, cosmeticId: string | null): Promise<string | null> {
  const { data, error } = await supabase.rpc('equip_cosmetic', {
    p_user_id: userId,
    p_category: 'thread_frame',
    p_cosmetic_id: cosmeticId ?? '',
  })
  if (error) throw new Error(error.message || 'Failed to equip decoration')
  const root = (data ?? {}) as any
  return root.default_thread_frame_id ?? null
}
