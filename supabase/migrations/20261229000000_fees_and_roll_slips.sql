-- Semester & Examination Fees, Slip Uploads, and Exam Roll No Slips

create table if not exists public.fee_plans (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  fee_type      text not null check (fee_type in ('semester', 'examination')),
  amount        integer not null check (amount > 0),
  due_date      date,
  department_id uuid references public.departments (id) on delete set null,
  batch_id      uuid references public.batches (id) on delete set null,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);

create table if not exists public.student_fees (
  id               uuid primary key default gen_random_uuid(),
  student_id       uuid not null references public.students (id) on delete cascade,
  fee_plan_id      uuid references public.fee_plans (id) on delete set null,
  title            text not null,
  fee_type         text not null check (fee_type in ('semester', 'examination')),
  amount           integer not null check (amount > 0),
  due_date         date,
  status           text not null default 'unpaid' check (status in ('unpaid', 'pending', 'paid', 'rejected')),
  slip_path        text,
  slip_uploaded_at timestamptz,
  reject_reason    text,
  receipt_no       text,
  paid_at          timestamptz,
  verified_by      uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (student_id, fee_plan_id)
);

create index if not exists student_fees_student_idx on public.student_fees (student_id);
create index if not exists student_fees_status_idx on public.student_fees (status);

create table if not exists public.exam_schedules (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  session_label text,
  department_id uuid not null references public.departments (id) on delete cascade,
  batch_id      uuid not null references public.batches (id) on delete cascade,
  section       text,
  instructions  text,
  is_active     boolean not null default true,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);

create index if not exists exam_schedules_class_idx on public.exam_schedules (department_id, batch_id);

create table if not exists public.exam_schedule_items (
  id          uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.exam_schedules (id) on delete cascade,
  subject_id  uuid not null references public.subjects (id) on delete cascade,
  exam_date   date not null,
  time_label  text not null,
  room        text,
  sort_order  integer not null default 0
);

create index if not exists exam_schedule_items_schedule_idx on public.exam_schedule_items (schedule_id, exam_date, sort_order);

-- Private bucket for fee slip images (300 KB limit enforced on Supabase Storage when columns exist)
insert into storage.buckets (id, name, public)
values ('fee-slips', 'fee-slips', false)
on conflict (id) do nothing;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit'
  ) then
    update storage.buckets
       set file_size_limit = 307200,
           allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
     where id = 'fee-slips';
  end if;
end $$;

-- RLS
alter table public.fee_plans enable row level security;
alter table public.student_fees enable row level security;
alter table public.exam_schedules enable row level security;
alter table public.exam_schedule_items enable row level security;

create policy fee_plans_admin on public.fee_plans for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy student_fees_admin on public.student_fees for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy student_fees_student_select on public.student_fees for select to authenticated
  using (student_id = public.my_student_id());

create policy exam_schedules_read on public.exam_schedules for select to authenticated using (true);
create policy exam_schedules_admin on public.exam_schedules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy exam_schedule_items_read on public.exam_schedule_items for select to authenticated using (true);
create policy exam_schedule_items_admin on public.exam_schedule_items for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
