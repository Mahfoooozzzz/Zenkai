-- Zenkai Redeem Codes System
-- Run in Supabase SQL Editor if not applied via MCP.

CREATE TABLE IF NOT EXISTS public.redeem_codes (
    code text PRIMARY KEY,
    reward_type text NOT NULL DEFAULT 'coins' CHECK (reward_type IN ('coins', 'cosmetic', 'both')),
    coin_amount integer NOT NULL DEFAULT 0 CHECK (coin_amount >= 0),
    cosmetic_id text REFERENCES public.cosmetic_items(id) ON DELETE SET NULL,
    max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
    uses_count integer NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
    expires_at timestamptz,
    is_active boolean NOT NULL DEFAULT true,
    description text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.redeem_code_claims (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL REFERENCES public.redeem_codes(code) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    coin_amount integer NOT NULL DEFAULT 0,
    cosmetic_id text,
    transaction_id uuid REFERENCES public.wallet_transactions(id),
    claimed_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (code, user_id)
);

ALTER TABLE public.redeem_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.redeem_code_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own redeem claims" ON public.redeem_code_claims;
CREATE POLICY "Users can view own redeem claims"
    ON public.redeem_code_claims
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.redeem_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_code text := upper(trim(coalesce(p_code, '')));
    v_promo record;
    v_already_claimed uuid;
    v_balance_before integer := 0;
    v_balance_after integer := 0;
    v_tx_id uuid;
    v_cosmetic_name text;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF v_code = '' THEN
        RAISE EXCEPTION 'Please enter a valid redeem code';
    END IF;

    SELECT * INTO v_promo
    FROM public.redeem_codes
    WHERE code = v_code
    FOR UPDATE;

    IF NOT FOUND OR v_promo.is_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Invalid or inactive redeem code';
    END IF;

    IF v_promo.expires_at IS NOT NULL AND v_promo.expires_at <= now() THEN
        RAISE EXCEPTION 'This redeem code has expired';
    END IF;

    IF v_promo.max_uses IS NOT NULL AND v_promo.uses_count >= v_promo.max_uses THEN
        RAISE EXCEPTION 'This redeem code has reached its redemption limit';
    END IF;

    SELECT id INTO v_already_claimed
    FROM public.redeem_code_claims
    WHERE code = v_code AND user_id = v_uid;

    IF FOUND THEN
        RAISE EXCEPTION 'You have already redeemed this code';
    END IF;

    INSERT INTO public.user_wallets (user_id, balance)
    VALUES (v_uid, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT balance INTO v_balance_before
    FROM public.user_wallets
    WHERE user_id = v_uid
    FOR UPDATE;

    v_balance_after := v_balance_before;

    IF COALESCE(v_promo.coin_amount, 0) > 0 THEN
        v_balance_after := v_balance_before + v_promo.coin_amount;

        UPDATE public.user_wallets
        SET balance = v_balance_after, updated_at = now()
        WHERE user_id = v_uid;

        INSERT INTO public.wallet_transactions (
            user_id, transaction_type, amount, balance_before, balance_after,
            source, reference_id, description, metadata
        ) VALUES (
            v_uid, 'earn', v_promo.coin_amount, v_balance_before, v_balance_after,
            'promotional_reward', v_code,
            COALESCE(NULLIF(trim(v_promo.description), ''), 'Redeem Code: ' || v_code),
            jsonb_build_object('code', v_code, 'reward_type', v_promo.reward_type)
        )
        RETURNING id INTO v_tx_id;
    END IF;

    IF v_promo.cosmetic_id IS NOT NULL THEN
        INSERT INTO public.user_cosmetic_inventory (user_id, cosmetic_id, transaction_id)
        VALUES (v_uid, v_promo.cosmetic_id, v_tx_id)
        ON CONFLICT (user_id, cosmetic_id) DO NOTHING;

        SELECT name INTO v_cosmetic_name
        FROM public.cosmetic_items
        WHERE id = v_promo.cosmetic_id;
    END IF;

    UPDATE public.redeem_codes
    SET uses_count = uses_count + 1
    WHERE code = v_code;

    INSERT INTO public.redeem_code_claims (
        code, user_id, coin_amount, cosmetic_id, transaction_id
    ) VALUES (
        v_code, v_uid, COALESCE(v_promo.coin_amount, 0), v_promo.cosmetic_id, v_tx_id
    );

    RETURN jsonb_build_object(
        'redeemed', true,
        'code', v_code,
        'coin_amount', COALESCE(v_promo.coin_amount, 0),
        'cosmetic_id', v_promo.cosmetic_id,
        'cosmetic_name', v_cosmetic_name,
        'balance', v_balance_after
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.redeem_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_code(text) TO authenticated;

-- Examples:
-- 1) Single-user code (only 1 user can redeem, expires in 24h):
-- INSERT INTO public.redeem_codes (code, reward_type, coin_amount, max_uses, expires_at, description)
-- VALUES ('ZENKAI1ONLY', 'coins', 500, 1, now() + interval '24 hours', 'Exclusive 1-user drop');
--
-- 2) 5-user limited-time code:
-- INSERT INTO public.redeem_codes (code, reward_type, coin_amount, max_uses, expires_at, description)
-- VALUES ('WINTER5', 'coins', 100, 5, now() + interval '7 days', 'Winter giveaway (5 users)');
--
-- 3) Unlimited users (max_uses = NULL) with cosmetic + coins:
-- INSERT INTO public.redeem_codes (code, reward_type, coin_amount, cosmetic_id, max_uses, description)
-- VALUES ('ZENKAIFAN', 'both', 50, 'your_cosmetic_id', NULL, 'Community reward');

-- Active 1000 ZC Winter drop for 11 users:
INSERT INTO public.redeem_codes (code, reward_type, coin_amount, max_uses, is_active, description)
VALUES ('ZENKAIWINTER1000', 'coins', 1000, 11, true, 'Winter Update 1000 ZC Drop (11 Users)')
ON CONFLICT (code) DO NOTHING;

-- Additional epic drops (20 users x 500 ZC, 30 users x 250 ZC):
INSERT INTO public.redeem_codes (code, reward_type, coin_amount, max_uses, is_active, description)
VALUES
    ('ZENKAISHADOW500', 'coins', 500, 20, true, 'Shadow Realm 500 ZC Drop (20 Users)'),
    ('ZENKAIFROST250', 'coins', 250, 30, true, 'Frost Surge 250 ZC Drop (30 Users)')
ON CONFLICT (code) DO NOTHING;

-- Single-user 5000 ZC drop:
INSERT INTO public.redeem_codes (code, reward_type, coin_amount, max_uses, is_active, description)
VALUES ('ZENKAIAPEX5000', 'coins', 5000, 1, true, 'Apex 5000 ZC Drop (1 User Only)')
ON CONFLICT (code) DO NOTHING;

