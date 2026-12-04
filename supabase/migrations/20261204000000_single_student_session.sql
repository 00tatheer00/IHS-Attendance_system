-- Enforce single active session per student: logging in on a new device
-- updates active_session_id so any earlier device is signed out cleanly.
alter table public.profiles
  add column if not exists active_session_id uuid;

do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception
  when duplicate_object then null;
end $$;
