-- =============================================================================
-- EFAZONE India Pvt Ltd — Dynamic SEO Blog System Schema & Security Migration
-- Target: Supabase (PostgreSQL 15+)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. BLOG CATEGORIES
CREATE TABLE IF NOT EXISTS public.blog_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 120),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  image_alt TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. BLOGS
CREATE TABLE IF NOT EXISTS public.blogs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 3 AND char_length(title) <= 220),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  excerpt TEXT NOT NULL DEFAULT '',
  content_html TEXT NOT NULL DEFAULT '',
  featured_image_url TEXT,
  featured_image_alt TEXT NOT NULL DEFAULT '',
  additional_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  category_id UUID REFERENCES public.blog_categories(id) ON DELETE RESTRICT,
  author_name TEXT NOT NULL DEFAULT 'EFAZONE Editorial Team',
  author_designation TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'scheduled')),
  is_featured BOOLEAN NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  related_blog_ids UUID[] NOT NULL DEFAULT '{}',
  key_takeaways JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Independent SEO, Open Graph, Twitter & Schema Controls
  seo_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  focus_keyword TEXT NOT NULL DEFAULT '',
  canonical_url TEXT NOT NULL DEFAULT '',
  og_title TEXT NOT NULL DEFAULT '',
  og_description TEXT NOT NULL DEFAULT '',
  og_image TEXT NOT NULL DEFAULT '',
  twitter_title TEXT NOT NULL DEFAULT '',
  twitter_description TEXT NOT NULL DEFAULT '',
  twitter_image TEXT NOT NULL DEFAULT '',
  schema_type TEXT NOT NULL DEFAULT 'BlogPosting' CHECK (schema_type IN ('BlogPosting', 'Article', 'NewsArticle')),
  custom_schema_json JSONB,
  no_index BOOLEAN NOT NULL DEFAULT false
);

-- 3. BLOG TAGS
CREATE TABLE IF NOT EXISTS public.blog_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 1 AND char_length(name) <= 80),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. BLOG TAG RELATIONS (Many-to-Many)
CREATE TABLE IF NOT EXISTS public.blog_tag_relations (
  blog_id UUID NOT NULL REFERENCES public.blogs(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.blog_tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blog_id, tag_id)
);

-- 5. BLOG FAQS (Structured FAQ content + conditional FAQPage schema)
CREATE TABLE IF NOT EXISTS public.blog_faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blog_id UUID NOT NULL REFERENCES public.blogs(id) ON DELETE CASCADE,
  question TEXT NOT NULL CHECK (char_length(trim(question)) > 0),
  answer TEXT NOT NULL CHECK (char_length(trim(answer)) > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_blogs_status_published ON public.blogs (status, published_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_blogs_category ON public.blogs (category_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_blogs_featured ON public.blogs (is_featured) WHERE deleted_at IS NULL AND status = 'published';
CREATE INDEX IF NOT EXISTS idx_blog_faqs_blog_id ON public.blog_faqs (blog_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_blog_tag_rel_tag ON public.blog_tag_relations (tag_id);

-- UPDATED_AT TRIGGER
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_blog_categories_updated ON public.blog_categories;
CREATE TRIGGER trg_blog_categories_updated
  BEFORE UPDATE ON public.blog_categories
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_blogs_updated ON public.blogs;
CREATE TRIGGER trg_blogs_updated
  BEFORE UPDATE ON public.blogs
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Note: Server API uses SUPABASE_SERVICE_ROLE_KEY (bypasses RLS) after
-- verifying HMAC-signed admin session cookies. Anonymous/public keys only read
-- active, published articles & their public taxonomy metadata.
-- =============================================================================

ALTER TABLE public.blog_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blogs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_tag_relations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_faqs ENABLE ROW LEVEL SECURITY;

-- Public read access ONLY for published, non-deleted, non-future blogs
DROP POLICY IF EXISTS "Public read published blogs" ON public.blogs;
CREATE POLICY "Public read published blogs"
  ON public.blogs
  FOR SELECT
  TO anon, authenticated
  USING (
    deleted_at IS NULL
    AND (
      status = 'published'
      OR (status = 'scheduled' AND published_at IS NOT NULL AND published_at <= now())
    )
  );

-- Public read access to categories & tags
DROP POLICY IF EXISTS "Public read blog categories" ON public.blog_categories;
CREATE POLICY "Public read blog categories"
  ON public.blog_categories
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public read blog tags" ON public.blog_tags;
CREATE POLICY "Public read blog tags"
  ON public.blog_tags
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Tag relations and FAQs only readable publicly if parent blog is published & active
DROP POLICY IF EXISTS "Public read published blog tag relations" ON public.blog_tag_relations;
CREATE POLICY "Public read published blog tag relations"
  ON public.blog_tag_relations
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.blogs b
      WHERE b.id = blog_tag_relations.blog_id
        AND b.deleted_at IS NULL
        AND (b.status = 'published' OR (b.status = 'scheduled' AND b.published_at IS NOT NULL AND b.published_at <= now()))
    )
  );

DROP POLICY IF EXISTS "Public read published blog faqs" ON public.blog_faqs;
CREATE POLICY "Public read published blog faqs"
  ON public.blog_faqs
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.blogs b
      WHERE b.id = blog_faqs.blog_id
        AND b.deleted_at IS NULL
        AND (b.status = 'published' OR (b.status = 'scheduled' AND b.published_at IS NOT NULL AND b.published_at <= now()))
    )
  );

-- =============================================================================
-- SUPABASE STORAGE BUCKET FOR BLOG MEDIA
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'blog-media',
  'blog-media',
  true,
  5242880,
  ARRAY['image/webp', 'image/png', 'image/jpeg', 'image/jpg', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read blog media" ON storage.objects;
CREATE POLICY "Public read blog media"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'blog-media');
