-- Student information form: students fill in their own details once
-- (email is used later to send them their attendance reports).

alter table public.students
  add column if not exists email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column if not exists info_submitted_at timestamptz;

-- One email per student
create unique index if not exists students_email_key on public.students (lower(email)) where email is not null;
