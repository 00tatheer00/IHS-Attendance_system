-- Every attendance email sent to a student (or that failed), so the same
-- email isn't sent twice and the daily limit of the email service is kept.
create table if not exists public.email_log (
  id         bigint generated always as identity primary key,
  student_id uuid references public.students (id) on delete cascade,
  email      text not null,
  kind       text not null check (kind in ('report', 'weekly', 'warning')),
  status     text not null check (status in ('sent', 'failed')),
  error      text,
  sent_at    timestamptz not null default now()
);
create index if not exists email_log_student_idx on public.email_log (student_id, kind, sent_at desc);
create index if not exists email_log_sent_idx on public.email_log (sent_at desc);
alter table public.email_log enable row level security;
drop policy if exists email_log_select on public.email_log;
create policy email_log_select on public.email_log for select to authenticated using (public.is_staff());
