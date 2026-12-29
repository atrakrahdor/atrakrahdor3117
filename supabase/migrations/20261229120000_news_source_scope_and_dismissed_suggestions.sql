ALTER TABLE public.atrak_news_inbox
  DROP CONSTRAINT IF EXISTS atrak_news_inbox_status_check;

ALTER TABLE public.atrak_news_inbox
  ADD CONSTRAINT atrak_news_inbox_status_check
  CHECK (status = ANY (ARRAY['needs_ai'::text,'draft'::text,'published'::text,'rejected'::text,'error'::text,'dismissed'::text]));
