-- Mobile Web Push subscriptions for students (class reminders + attendance alerts)
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  student_id uuid references public.students (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_student_idx on public.push_subscriptions (student_id);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy push_own_select on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());
create policy push_own_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid());
create policy push_own_update on public.push_subscriptions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_own_delete on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());

-- Prevents duplicate timetable reminder pushes for the same slot on the same day.
create table if not exists public.push_log (
  slot_id   text not null,
  sent_date date not null,
  sent_at   timestamptz not null default now(),
  primary key (slot_id, sent_date)
);

alter table public.push_log enable row level security;
