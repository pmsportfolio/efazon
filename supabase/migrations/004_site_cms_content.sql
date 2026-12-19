-- =============================================================================
-- EFAZONE — Persistent Website CMS & Custom Sections Storage
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.site_cms_content (
  key TEXT PRIMARY KEY,
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_site_cms_content_updated ON public.site_cms_content;
CREATE TRIGGER trg_site_cms_content_updated
  BEFORE UPDATE ON public.site_cms_content
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.site_cms_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read site cms content" ON public.site_cms_content;
CREATE POLICY "Public read site cms content"
  ON public.site_cms_content
  FOR SELECT
  TO anon, authenticated
  USING (key = 'main');
