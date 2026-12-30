-- Add covering indexes for the two news-engine foreign keys flagged by Supabase performance advisors.
-- These are additive, non-destructive indexes; no rows or existing indexes are changed.
CREATE INDEX IF NOT EXISTS idx_atrak_news_engine_settings_updated_by
  ON public.atrak_news_engine_settings (updated_by);

CREATE INDEX IF NOT EXISTS idx_atrak_news_inbox_reviewed_by
  ON public.atrak_news_inbox (reviewed_by);
