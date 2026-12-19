-- =============================================================================
-- EFAZONE Blog — Brand Homepage Auto-Linking Settings Migration
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.blog_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_blog_settings_updated ON public.blog_settings;
CREATE TRIGGER trg_blog_settings_updated
  BEFORE UPDATE ON public.blog_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

INSERT INTO public.blog_settings (key, value)
VALUES (
  'brand_auto_link',
  '{
    "enabled": true,
    "keywords": [
      "EFAZONE India Private Limited",
      "EFAZONE India Pvt Ltd",
      "EFA ZONE India Pvt Ltd",
      "EFAZONE India",
      "EFAZONE",
      "EFA ZONE"
    ]
  }'::jsonb
)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.blog_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read brand auto link settings" ON public.blog_settings;
CREATE POLICY "Public read brand auto link settings"
  ON public.blog_settings
  FOR SELECT
  TO anon, authenticated
  USING (key = 'brand_auto_link');
