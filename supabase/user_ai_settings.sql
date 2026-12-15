-- Per-user Zenka AI companion customization (Chai-style personality, gender, sliders & R2 avatar/banner)
CREATE TABLE IF NOT EXISTS public.user_ai_settings (
    user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    ai_name text NOT NULL DEFAULT 'Haru',
    gender text NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female', 'neutral')),
    personality_preset text NOT NULL DEFAULT 'calm_companion',
    charm integer NOT NULL DEFAULT 70 CHECK (charm >= 0 AND charm <= 100),
    attraction integer NOT NULL DEFAULT 40 CHECK (attraction >= 0 AND attraction <= 100),
    affection integer NOT NULL DEFAULT 65 CHECK (affection >= 0 AND affection <= 100),
    roleplay_actions boolean NOT NULL DEFAULT true,
    custom_prompt text NOT NULL DEFAULT '',
    avatar_url text,
    banner_url text,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_ai_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own AI settings" ON public.user_ai_settings;
CREATE POLICY "Users can manage own AI settings"
    ON public.user_ai_settings
    FOR ALL
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
