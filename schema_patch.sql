-- ============================================================
-- BoardTrack - final phase schema patch
-- Adds display_order to chapters for drag-and-drop sorting.
-- Run this once in the Supabase SQL Editor.
-- ============================================================

alter table public.chapters
  add column if not exists display_order integer not null default 0;

-- Backfill a stable initial order (position within each subject,
-- oldest chapter first) so existing rows sort deterministically.
with ordered as (
  select
    id,
    (row_number() over (partition by subject_id order by created_at) - 1) as rn
  from public.chapters
)
update public.chapters c
set display_order = o.rn
from ordered o
where c.id = o.id
  and c.display_order = 0;

-- Required grant block (table-level grants already cover the new
-- column; reasserted for completeness per project convention).
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
