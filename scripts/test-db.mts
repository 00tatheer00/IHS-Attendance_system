/**
 * Runs the Supabase migration against an in-process Postgres (PGlite) with
 * minimal stubs for Supabase's auth/storage schemas, then exercises the
 * attendance flow and RLS. Usage: npx tsx scripts/test-db.mts
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const db = new PGlite();

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  create publication supabase_realtime;
  grant usage on schema public, auth, storage to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
`);

for (const f of readdirSync("supabase/migrations").sort()) {
  await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  console.log("✓ applied", f);
}
await db.exec(`
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant select on public.student_course_stats, public.offering_summary, public.class_summary, public.session_summary to authenticated;
`);

const ADMIN = "00000000-0000-0000-0000-00000000000a";
const STU_USER = "00000000-0000-0000-0000-00000000000b";

const one = async <T,>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows[0];

// Act as a given user through RLS.
async function as<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.uid', '${uid}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.uid', '', false);`); }
}

// --- setup as superuser
await db.exec(`
  insert into auth.users values ('${ADMIN}', 'teacher@ihs'), ('${STU_USER}', 'car-f26-01@students');
  insert into public.profiles (id, role, full_name) values
    ('${ADMIN}', 'admin', 'ICT Teacher'), ('${STU_USER}', 'student', 'Muhammad Aimal Khan');
  insert into public.teachers (user_id, full_name) values ('${ADMIN}', 'ICT Teacher');
`);
const cls = await one<{ id: string }>(`
  insert into public.classes (department_id, batch_id)
  select d.id, b.id from public.departments d, public.batches b where d.code='CAR' and b.name='Batch 3'
  returning id`);
await db.query(
  `insert into public.students (roll_no, full_name, class_id, user_id) values
   ('CAR-F26-01','Muhammad Aimal Khan',$1,$2), ('CAR-F26-02','Sajid Khan',$1,null), ('CAR-F26-03','Shah Faisal',$1,null)`,
  [cls!.id, STU_USER],
);

// --- offering creation auto-enrolls the class
const off = await as(ADMIN, () => one<{ id: string }>(`
  insert into public.course_offerings (subject_id, class_id, teacher_id)
  select s.id, $1, public.my_teacher_id() from public.subjects s where s.code='ICT' returning id`, [cls!.id]));
const enrolled = await one<{ n: number }>(`select count(*)::int n from public.enrollments where offering_id=$1`, [off!.id]);
assert.equal(enrolled!.n, 3); console.log("✓ offering auto-enrolls class (3)");

// late joiner is enrolled automatically
await db.query(`insert into public.students (roll_no, full_name, class_id) values ('CAR-F26-04','Mehwish Ali',$1)`, [cls!.id]);
assert.equal((await one<{ n: number }>(`select count(*)::int n from public.enrollments where offering_id=$1`, [off!.id]))!.n, 4);
console.log("✓ new student auto-enrolled");

// --- session + scanning
const ses = await as(ADMIN, () => one<{ id: string }>(`insert into public.sessions (offering_id) values ($1) returning id`, [off!.id]));
const tok = (roll: string) => one<{ qr_token: string }>(`select qr_token from public.students where roll_no=$1`, [roll]);
const t1 = (await tok("CAR-F26-01"))!.qr_token;
assert.match(t1, /^[0-9a-f]{16}$/);

const scan = (token: string) => as(ADMIN, () =>
  one<{ r: { result: string } }>(`select public.mark_attendance($1, $2) r`, [ses!.id, token]));
assert.equal((await scan(t1))!.r.result, "marked");
assert.equal((await scan(t1))!.r.result, "already");
assert.equal((await scan("nope"))!.r.result, "unknown");
assert.equal((await scan((await tok("CAR-F26-02"))!.qr_token))!.r.result, "marked");
console.log("✓ scan marks once, duplicates rejected, unknown tokens rejected");

// --- close: the rest become absent
const absent = await as(ADMIN, () => one<{ n: number }>(`select public.close_session($1) n`, [ses!.id]));
assert.equal(absent!.n, 2);
assert.equal((await scan(t1))!.r.result, "session_closed");
console.log("✓ close_session marks 2 absent and blocks further scans");

// --- correction is audited
const s3 = (await one<{ id: string }>(`select id from public.students where roll_no='CAR-F26-03'`))!.id;
await as(ADMIN, () => db.query(`select public.set_attendance_status($1,$2,'excused','Medical leave')`, [ses!.id, s3]));
const audit = await one<{ old_status: string; new_status: string; reason: string }>(`select * from public.attendance_audit`);
assert.deepEqual([audit!.old_status, audit!.new_status, audit!.reason], ["absent", "excused", "Medical leave"]);
console.log("✓ edits recorded in audit log");

// --- stats view
const st = await as(ADMIN, () => db.query<{ roll_no: string; total: number; present: number; percentage: string | null }>(`
  select s.roll_no, v.total::int, v.present::int, v.percentage from public.student_course_stats v
  join public.students s on s.id = v.student_id order by s.roll_no`));
assert.deepEqual(st.rows.map((r) => [r.roll_no, r.total, r.present, r.percentage]), [
  ["CAR-F26-01", 1, 1, "100.0"],
  ["CAR-F26-02", 1, 1, "100.0"],
  ["CAR-F26-03", 1, 0, null], // excused → excluded from denominator
  ["CAR-F26-04", 1, 0, "0.0"],
]);
console.log("✓ stats view totals and percentages");

// --- summary views
const os = await as(ADMIN, () => one<{ students: number; sessions: number }>(`select students::int, sessions::int from public.offering_summary`));
assert.deepEqual([os!.students, os!.sessions], [4, 1]);
const cs = await as(ADMIN, () => one<{ students: number }>(`select students::int from public.class_summary`));
assert.equal(cs!.students, 4);
const ss = await as(ADMIN, () => one<{ enrolled: number; present: number; absent: number; excused: number }>(`select enrolled::int, present::int, absent::int, excused::int from public.session_summary`));
assert.deepEqual([ss!.enrolled, ss!.present, ss!.absent, ss!.excused], [4, 2, 1, 1]);
console.log("✓ offering_summary / class_summary / session_summary counts");

// --- class upsert used by the importer (NULLS NOT DISTINCT conflict target)
await as(ADMIN, () => db.query(`insert into public.classes (department_id, batch_id, section)
  select department_id, batch_id, null from public.classes limit 1
  on conflict (department_id, batch_id, section) do nothing`));
assert.equal((await one<{ n: number }>(`select count(*)::int n from public.classes`))!.n, 1);
console.log("✓ class upsert with null section is idempotent");

// --- RLS: a second teacher sees only their own courses
const T2 = "00000000-0000-0000-0000-00000000000c";
await db.exec(`insert into auth.users values ('${T2}', 't2@ihs');
  insert into public.profiles (id, role, full_name) values ('${T2}', 'teacher', 'Teacher Two');
  insert into public.teachers (user_id, full_name) values ('${T2}', 'Teacher Two');`);
await as(T2, async () => {
  assert.equal((await db.query(`select id from public.course_offerings`)).rows.length, 0);
  assert.equal((await db.query(`select 1 from public.enrollments`)).rows.length, 0);
  assert.equal((await db.query(`select 1 from public.sessions`)).rows.length, 0);
  await assert.rejects(db.query(`select public.mark_attendance($1,$2)`, [ses!.id, t1]), /not allowed/);
  assert.equal((await db.query(`select 1 from public.students`)).rows.length, 0);
});
assert.equal((await as(ADMIN, () => db.query(`select id from public.course_offerings`))).rows.length, 1);
assert.equal((await as(ADMIN, () => db.query(`select 1 from public.students`))).rows.length, 4);
console.log("✓ RLS: other teachers can't see someone else's course or students; admin sees all");

// --- RLS: student sees only self
await as(STU_USER, async () => {
  const studs = await db.query(`select roll_no from public.students`);
  assert.deepEqual(studs.rows, [{ roll_no: "CAR-F26-01" }]);
  const att = await db.query(`select student_id from public.attendance`);
  assert.equal(att.rows.length, 1);
  const stats = await db.query(`select total from public.student_course_stats`);
  assert.equal(stats.rows.length, 1);
  assert.equal((await db.query(`select id from public.sessions`)).rows.length, 1);
  await assert.rejects(db.query(`select public.mark_attendance($1,$2)`, [ses!.id, t1]), /not allowed/);
  const upd = await db.query(`update public.attendance set status='present' returning id`);
  assert.equal(upd.rows.length, 0);
});
console.log("✓ RLS: student reads only own data and cannot mark/edit attendance");

// --- Double period: the course's teacher copies a finished class (same attendance) to a later time
await as(ADMIN, async () => {
  const copy = await one<{ id: string }>(`insert into public.sessions (offering_id, session_date, started_at, closed_at, status, topic)
    select offering_id, session_date, started_at + interval '1 hour', started_at + interval '1 hour', 'closed', '2nd period'
    from public.sessions where id = $1 returning id`, [ses!.id]);
  await db.query(`insert into public.attendance (session_id, student_id, status, method, note, marked_at)
    select $1, student_id, status, method, note, now() from public.attendance where session_id = $2`, [copy!.id, ses!.id]);
  const n = await one<{ n: number }>(`select count(*)::int n from public.attendance where session_id = $1`, [copy!.id]);
  assert.equal(n!.n, 4);
});
const st2 = await as(ADMIN, () => one<{ total: number; present: number }>(`select v.total::int, v.present::int from public.student_course_stats v
  join public.students s on s.id = v.student_id where s.roll_no = 'CAR-F26-01'`));
assert.deepEqual([st2!.total, st2!.present], [2, 2]);
console.log("✓ double period: a class and its attendance can be duplicated and count twice");

// --- Only the owner (first admin) can delete attendance; a second admin and the course's teacher can't
const MGR = "00000000-0000-0000-0000-00000000000d";
await db.exec(`insert into auth.users values ('${MGR}', 'manager@ihs');
  insert into public.profiles (id, role, full_name, created_at) values ('${MGR}', 'admin', 'Manager', now() + interval '1 day');`);
// give T2 their own course + class, so they "manage" it
const off2 = await as(ADMIN, () => one<{ id: string }>(`
  insert into public.course_offerings (subject_id, class_id, teacher_id, term_label)
  select s.id, $1, (select id from public.teachers where user_id = $2), 'Other term' from public.subjects s where s.code='ICT' returning id`, [cls!.id, T2]));
const ses2 = await as(T2, () => one<{ id: string }>(`insert into public.sessions (offering_id) values ($1) returning id`, [off2!.id]));
for (const who of [T2, MGR]) {
  await as(who, async () => {
    assert.equal((await db.query(`delete from public.sessions where id = $1 returning id`, [ses2!.id])).rows.length, 0);
    assert.equal((await db.query(`delete from public.attendance returning id`)).rows.length, 0);
    assert.equal((await db.query(`delete from public.course_offerings where id = $1 returning id`, [off2!.id])).rows.length, 0);
  });
}
// the manager can still take attendance in any course
await as(MGR, () => db.query(`update public.sessions set topic = 'Checked' where id = $1`, [ses2!.id]));
assert.equal((await as(ADMIN, () => db.query(`delete from public.sessions where id = $1 returning id`, [ses2!.id]))).rows.length, 1);
console.log("✓ only the owner can delete classes held, attendance and courses");

// --- form_reentry is server-only (no access for signed-in users)
await db.query(`insert into public.form_reentry (roll_no, class_id) values ('CAR-F26-99', $1)`, [cls!.id]);
for (const who of [ADMIN, T2, STU_USER]) {
  await as(who, async () => {
    assert.equal((await db.query(`select 1 from public.form_reentry`)).rows.length, 0);
    await assert.rejects(db.query(`insert into public.form_reentry (roll_no, class_id) values ('CAR-F26-98', $1)`, [cls!.id]));
  });
}
console.log("✓ form_reentry is only used by the server");

// --- email_log: staff can read it, nobody signed in can write it, students can't see it
await db.query(`insert into public.email_log (student_id, email, kind, status) select id, 'x@y.z', 'report', 'sent' from public.students limit 1`);
assert.equal((await as(ADMIN, () => db.query(`select 1 from public.email_log`))).rows.length, 1);
assert.equal((await as(STU_USER, () => db.query(`select 1 from public.email_log`))).rows.length, 0);
await as(ADMIN, () => assert.rejects(db.query(`insert into public.email_log (email, kind, status) values ('a@b.c', 'report', 'sent')`)));
await db.query(`insert into public.email_log (email, kind, status) values ('a@b.c', 'login', 'sent')`);
await assert.rejects(db.query(`insert into public.email_log (email, kind, status) values ('a@b.c', 'spam', 'sent')`));
console.log("✓ email_log: staff read only, written by the server");

// --- fees & exam schedules: admin writes, student reads only own fees
const plan = await as(ADMIN, () => one<{ id: string }>(`insert into public.fee_plans (title, fee_type, amount) values ('Fall 2026 Semester', 'semester', 25000) returning id`));
await as(ADMIN, () => db.query(`insert into public.student_fees (student_id, fee_plan_id, title, fee_type, amount) select id, $1, 'Fall 2026 Semester', 'semester', 25000 from public.students`, [plan!.id]));
assert.equal((await as(STU_USER, () => db.query(`select 1 from public.student_fees`))).rows.length, 1);
assert.equal((await as(STU_USER, () => db.query(`update public.student_fees set status = 'paid' returning id`))).rows.length, 0);
await as(T2, () => assert.rejects(db.query(`insert into public.fee_plans (title, fee_type, amount) values ('Hack', 'semester', 100)`)));
console.log("✓ fees & roll slips: admin manages, student reads only own");

console.log("\nAll database checks passed.");
