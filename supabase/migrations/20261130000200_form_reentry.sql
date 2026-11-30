-- Students deleted by staff may fill in the student form again: their roll
-- number and class are remembered here until they do. Only the server
-- (service role) reads or writes this table.
create table if not exists public.form_reentry (
  roll_no    text primary key check (roll_no = upper(roll_no)),
  class_id   uuid not null references public.classes (id) on delete cascade,
  deleted_at timestamptz not null default now()
);
alter table public.form_reentry enable row level security;
