-- Only the owner (the first administrator, created on /setup) may permanently
-- delete attendance: classes held (sessions), attendance records and courses
-- (deleting a course deletes its classes and attendance). Other admins
-- (management) and teachers keep every other right.

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    auth.uid() = (select id from public.profiles where role = 'admin' order by created_at, id limit 1),
    false)
$$;
revoke execute on function public.is_owner() from public, anon;
grant  execute on function public.is_owner() to authenticated;

-- sessions: manage = insert/update; delete = owner only
drop policy if exists sessions_write on public.sessions;
create policy sessions_insert on public.sessions for insert to authenticated
  with check (public.can_manage_offering(offering_id));
create policy sessions_update on public.sessions for update to authenticated
  using (public.can_manage_offering(offering_id)) with check (public.can_manage_offering(offering_id));
create policy sessions_delete on public.sessions for delete to authenticated
  using (public.is_owner());

-- attendance records: same split
drop policy if exists attendance_write on public.attendance;
create policy attendance_insert on public.attendance for insert to authenticated
  with check (public.can_manage_offering(public.session_offering(session_id)));
create policy attendance_update on public.attendance for update to authenticated
  using (public.can_manage_offering(public.session_offering(session_id)))
  with check (public.can_manage_offering(public.session_offering(session_id)));
create policy attendance_delete on public.attendance for delete to authenticated
  using (public.is_owner());

-- courses: deleting one removes all its attendance
drop policy if exists offerings_delete on public.course_offerings;
create policy offerings_delete on public.course_offerings for delete to authenticated
  using (public.is_owner());
