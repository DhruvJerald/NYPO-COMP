-- ============================================================
-- BoardTrack - Phase 1: Supabase Foundation
-- Run this entire file, once, in the Supabase SQL Editor.
-- ============================================================

-- Enable the UUID generator used for all primary keys.
create extension if not exists "pgcrypto";

-- ------------------------------------------------------------
-- TABLE: profiles
-- One row per student. id mirrors auth.users.id.
-- NOTE: this app never stores or selects email/PII here.
-- ------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Student',
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- TABLE: exams
-- A dated milestone: exam, practical, admit_card, pre_board, result.
-- ------------------------------------------------------------
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  type text not null default 'exam'
    check (type in ('exam','practical','admit_card','pre_board','result')),
  date date not null,
  time time,
  notes text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- TABLE: subjects
-- A study subject, optionally linked to its main exam.
-- ------------------------------------------------------------
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  exam_id uuid references public.exams(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- TABLE: chapters
-- A chapter inside a subject, with an optional target completion date.
-- 'done' is the ONLY progress fact the client may write.
-- ------------------------------------------------------------
create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  target_date date,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================
-- Row Level Security
-- Every row is scoped to auth.uid(). No table is publicly
-- readable; anon can only see rows it owns (anon session has
-- its own uid, so anon users are isolated from each other too).
-- ============================================================

alter table public.profiles enable row level security;
alter table public.exams    enable row level security;
alter table public.subjects enable row level security;
alter table public.chapters enable row level security;

-- profiles: insert forces id = auth.uid() so a student can
-- only ever create their own row.
create or replace function public.force_profile_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.id := auth.uid();
  return new;
end;
$$;

drop trigger if exists trg_profiles_force_id on public.profiles;
create trigger trg_profiles_force_id
  before insert on public.profiles
  for each row execute function public.force_profile_id();

-- ------------------------------------------------------------
-- profiles policies
-- ------------------------------------------------------------
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own" on public.profiles
  for delete using (auth.uid() = id);

-- ------------------------------------------------------------
-- exams policies
-- ------------------------------------------------------------
drop policy if exists "exams_select_own" on public.exams;
create policy "exams_select_own" on public.exams
  for select using (auth.uid() = user_id);

drop policy if exists "exams_insert_own" on public.exams;
create policy "exams_insert_own" on public.exams
  for insert with check (auth.uid() = user_id);

drop policy if exists "exams_update_own" on public.exams;
create policy "exams_update_own" on public.exams
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "exams_delete_own" on public.exams;
create policy "exams_delete_own" on public.exams
  for delete using (auth.uid() = user_id);

-- ------------------------------------------------------------
-- subjects policies
-- Ownership chain check: a subject's exam_id, if set, must
-- belong to the same user before insert/update.
-- ------------------------------------------------------------
drop policy if exists "subjects_select_own" on public.subjects;
create policy "subjects_select_own" on public.subjects
  for select using (auth.uid() = user_id);

drop policy if exists "subjects_insert_own" on public.subjects;
create policy "subjects_insert_own" on public.subjects
  for insert with check (
    auth.uid() = user_id
    and (
      exam_id is null
      or exists (
        select 1 from public.exams e
        where e.id = exam_id and e.user_id = auth.uid()
      )
    )
  );

drop policy if exists "subjects_update_own" on public.subjects;
create policy "subjects_update_own" on public.subjects
  for update using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      exam_id is null
      or exists (
        select 1 from public.exams e
        where e.id = exam_id and e.user_id = auth.uid()
      )
    )
  );

drop policy if exists "subjects_delete_own" on public.subjects;
create policy "subjects_delete_own" on public.subjects
  for delete using (auth.uid() = user_id);

-- ------------------------------------------------------------
-- chapters policies
-- Ownership chain check: chapter's subject_id must belong to
-- the same user, so guessed IDs cannot be used to tamper
-- cross-account.
-- ------------------------------------------------------------
drop policy if exists "chapters_select_own" on public.chapters;
create policy "chapters_select_own" on public.chapters
  for select using (auth.uid() = user_id);

drop policy if exists "chapters_insert_own" on public.chapters;
create policy "chapters_insert_own" on public.chapters
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.subjects s
      where s.id = subject_id and s.user_id = auth.uid()
    )
  );

drop policy if exists "chapters_update_own" on public.chapters;
create policy "chapters_update_own" on public.chapters
  for update using (
    auth.uid() = user_id
    and exists (
      select 1 from public.subjects s
      where s.id = subject_id and s.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.subjects s
      where s.id = subject_id and s.user_id = auth.uid()
    )
  );

drop policy if exists "chapters_delete_own" on public.chapters;
create policy "chapters_delete_own" on public.chapters
  for delete using (
    auth.uid() = user_id
    and exists (
      select 1 from public.subjects s
      where s.id = subject_id and s.user_id = auth.uid()
    )
  );

-- Also harden subjects.exam_id change path via trigger:
-- never allow a subject row to point at another user's exam.
create or replace function public.check_subject_exam_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.exam_id is not null then
    if not exists (
      select 1 from public.exams e
      where e.id = new.exam_id and e.user_id = new.user_id
    ) then
      raise exception 'subject exam_id must belong to the same user';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_subjects_exam_owner on public.subjects;
create trigger trg_subjects_exam_owner
  before insert or update on public.subjects
  for each row execute function public.check_subject_exam_owner();

-- Force user_id to always equal the session user on insert,
-- so the client can never spoof someone else's uid.
create or replace function public.force_user_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.user_id := auth.uid();
  return new;
end;
$$;

-- Force user_id on exams/subjects/chapters inserts.
drop trigger if exists trg_exams_owner on public.exams;
create trigger trg_exams_owner
  before insert on public.exams
  for each row execute function public.force_user_id();

drop trigger if exists trg_subjects_owner on public.subjects;
create trigger trg_subjects_owner
  before insert on public.subjects
  for each row execute function public.force_user_id();

drop trigger if exists trg_chapters_owner on public.chapters;
create trigger trg_chapters_owner
  before insert on public.chapters
  for each row execute function public.force_user_id();

-- ------------------------------------------------------------
-- VIEW: subject_progress
-- Server-side computed progress and readiness. The client
-- NEVER writes or trusts a percentage or score; it only
-- reads this view.
-- readiness_score = (chapters_done / total_chapters) * 100
-- scaled by a time factor based on days until the linked
-- exam: >30 days => 1, 7..30 days => days/30,
-- under 7 days => days/7. Clamped to 0..100, rounded.
-- Never stored; always computed here.
-- ------------------------------------------------------------
drop view if exists public.subject_progress;
create or replace view public.subject_progress
with (security_invoker = true) as
select
  s.id as subject_id,
  s.user_id,
  s.name as subject_name,
  s.exam_id,
  count(c.id) as total_chapters,
  count(c.id) filter (where c.done) as done_chapters,
  case
    when count(c.id) = 0 then 0
    else round(
      100.0 * count(c.id) filter (where c.done) / count(c.id)
    )
  end as percent_done,
  greatest(0, (e.date - current_date)) as days_until_exam,
  case
    when count(c.id) = 0 then 0
    else greatest(0, least(100, round(
      (100.0 * count(c.id) filter (where c.done) / count(c.id)) *
      case
        when e.date is null then 1
        when (e.date - current_date) > 30 then 1
        when (e.date - current_date) >= 7 then (e.date - current_date) / 30.0
        else (e.date - current_date) / 7.0
      end
    )))
  end as readiness_score,
  case
    when count(c.id) = 0 then 'At risk'
    when greatest(0, least(100, round(
      (100.0 * count(c.id) filter (where c.done) / count(c.id)) *
      case
        when e.date is null then 1
        when (e.date - current_date) > 30 then 1
        when (e.date - current_date) >= 7 then (e.date - current_date) / 30.0
        else (e.date - current_date) / 7.0
      end
    ))) >= 65 then 'On track'
    when greatest(0, least(100, round(
      (100.0 * count(c.id) filter (where c.done) / count(c.id)) *
      case
        when e.date is null then 1
        when (e.date - current_date) > 30 then 1
        when (e.date - current_date) >= 7 then (e.date - current_date) / 30.0
        else (e.date - current_date) / 7.0
      end
    ))) >= 35 then 'Falling behind'
    else 'At risk'
  end as verdict
from public.subjects s
left join public.chapters c on c.subject_id = s.id
left join public.exams e on e.id = s.exam_id
group by s.id, s.user_id, s.name, s.exam_id, e.date;

-- ------------------------------------------------------------
-- GRANTS (hardening rule 2 - required block)
-- anon gets SELECT so RLS alone decides visibility.
-- ------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON public.subject_progress TO anon, authenticated;
