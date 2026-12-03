"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ensureClasses, mirrorCourses } from "@/lib/class-placement";
import { sectionForRoll, studentFormOpen } from "@/config/institute";
import { autoSendStudentLogin } from "@/lib/email/login";
import { normalizeRoll } from "./roll";

export type InfoFormState =
  | {
      error?: string;
      field?: string;
      /** What the student typed, so the form can be refilled after an error. */
      values?: Record<string, string>;
      ok?: { name: string; roll: string; department: string; section: string | null; batch: string; loginEmailed?: boolean };
    }
  | undefined;

const schema = z
  .object({
    roll_no: z.string().transform((v, ctx) => {
      const r = normalizeRoll(v);
      if (!r) {
        ctx.addIssue({ code: "custom", message: "Enter your complete roll number, e.g. CAR-F26-01" });
        return z.NEVER;
      }
      return r;
    }),
    full_name: z.string().trim().min(3, "Enter your full name").max(80).regex(/^[\p{L} .'-]+$/u, "Name can only contain letters"),
    father_name: z.string().trim().min(3, "Enter your father’s name").max(80).regex(/^[\p{L} .'-]+$/u, "Father’s name can only contain letters"),
    gender: z.enum(["male", "female"], { message: "Choose your gender" }),
    cnic: z.string().transform((v, ctx) => {
      const d = v.replace(/\D/g, "");
      if (d.length !== 13) {
        ctx.addIssue({ code: "custom", message: "CNIC / B-Form must have 13 digits" });
        return z.NEVER;
      }
      return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
    }),
    phone: z.string().transform((v, ctx) => {
      let d = v.replace(/\D/g, "");
      if (d.startsWith("92") && d.length === 12) d = `0${d.slice(2)}`;
      if (!/^03\d{9}$/.test(d)) {
        ctx.addIssue({ code: "custom", message: "Enter a mobile number like 03XX-XXXXXXX" });
        return z.NEVER;
      }
      return `${d.slice(0, 4)}-${d.slice(4)}`;
    }),
    email: z.string().trim().toLowerCase().email("Enter a valid email address").max(120),
    email_confirm: z.string().trim().toLowerCase(),
  })
  .refine((v) => v.email === v.email_confirm, { message: "The two emails don’t match", path: ["email_confirm"] });

const titleCase = (s: string) => s.replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s.'-])\p{L}/gu, (m) => m.toUpperCase());
const NOT_READY = "The form isn’t ready yet. Please try again later.";

/** Public: a student on the class list submits their own details once. */
export async function submitStudentInfo(_: InfoFormState, fd: FormData): Promise<InfoFormState> {
  const res = await submit(fd);
  if (res?.ok) return res;
  const values: Record<string, string> = {};
  for (const k of ["roll_no", "full_name", "father_name", "gender", "cnic", "phone", "email", "email_confirm"]) {
    const v = fd.get(k);
    if (typeof v === "string") values[k] = v.slice(0, 120);
  }
  return { ...res, values };
}

async function submit(fd: FormData): Promise<InfoFormState> {
  if (!studentFormOpen()) return { error: "Sorry, the form is closed. The last time to submit has passed. Please contact your teacher." };
  // Hidden field only bots fill in: reject quietly, save nothing
  if (String(fd.get("website") ?? "").trim()) return { error: NOT_READY };
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue?.message, field: issue?.path[0]?.toString() };
  }
  const v = { ...parsed.data, full_name: titleCase(parsed.data.full_name), father_name: titleCase(parsed.data.father_name) };
  const db = createAdminClient();

  // Only students already on the institute's class list can submit (no new records from the form)
  const { data: found, error: exErr } = await db.from("students").select(LOOKUP_SELECT).eq("roll_no", v.roll_no).maybeSingle();
  if (exErr) {
    console.error("student info form:", exErr.message);
    return { error: NOT_READY };
  }
  const existing = found as unknown as LookupRow | null;
  if (!existing) {
    // Not on the list: a student deleted by staff (back to their old class), or a new student adding themselves
    const place = (await reentryFor(v.roll_no)) ?? (await newPlacement(v.roll_no));
    if (!place) return { error: `${v.roll_no} can’t be added. Check your department and roll number, or ask your teacher.`, field: "roll_no" };
    const [byEmail, byCnic, byName] = await Promise.all([
      db.from("students").select("roll_no").ilike("email", v.email.replace(/[\\%_]/g, "\\$&")).limit(1),
      db.from("students").select("roll_no").eq("cnic", v.cnic).limit(1),
      db.from("students").select("roll_no").ilike("full_name", v.full_name).ilike("father_name", v.father_name).limit(1),
    ]);
    if (byEmail.data?.length) return { error: `This email is already used by ${byEmail.data[0]!.roll_no}.`, field: "email" };
    if (byCnic.data?.length) return { error: `This CNIC is already registered with ${byCnic.data[0]!.roll_no}.`, field: "cnic" };
    if (byName.data?.length) return { error: `${v.full_name} is already on the list as ${byName.data[0]!.roll_no}. Use that roll number.`, field: "full_name" };
    const classId = "class_id" in place ? place.class_id : await place.ensureClass();
    if (!classId) return { error: NOT_READY };
    const { error } = await db.from("students").insert({
      roll_no: v.roll_no,
      class_id: classId,
      full_name: v.full_name,
      father_name: v.father_name,
      gender: v.gender,
      cnic: v.cnic,
      phone: v.phone,
      email: v.email,
      info_submitted_at: new Date().toISOString(),
    });
    if (error) return failure(error);
    await db.from("form_reentry").delete().eq("roll_no", v.roll_no);
    const loginEmailed = await autoSendStudentLogin(db, v.roll_no);
    revalidatePath("/dashboard", "layout");
    return { ok: { name: v.full_name, roll: v.roll_no, department: place.department, section: place.section, batch: place.batch, loginEmailed } };
  }
  if (existing.status !== "active" || existing.class.department.is_locked) {
    return { error: `${v.roll_no} is not on the class list. Check the roll number on your ID card, or ask your teacher.`, field: "roll_no" };
  }
  if (existing.info_submitted_at) {
    return { error: `${v.roll_no} has already submitted the form. If something is wrong, tell your teacher.`, field: "roll_no" };
  }
  // The name must match the name on the class list (spelling may differ a little)
  if (!namesMatch(existing.full_name, v.full_name)) {
    return { error: `${v.roll_no} belongs to another student. Check your roll number.`, field: "roll_no" };
  }

  // The same person can't submit under another roll number
  const [byEmail, byCnic] = await Promise.all([
    db.from("students").select("roll_no").ilike("email", v.email.replace(/[\\%_]/g, "\\$&")).neq("roll_no", v.roll_no).limit(1),
    db.from("students").select("roll_no").eq("cnic", v.cnic).neq("roll_no", v.roll_no).limit(1),
  ]);
  if (byEmail.data?.length) return { error: `This email is already used by ${byEmail.data[0]!.roll_no}.`, field: "email" };
  if (byCnic.data?.length) return { error: `This CNIC is already registered with ${byCnic.data[0]!.roll_no}.`, field: "cnic" };

  const { data: done, error } = await db
    .from("students")
    .update({
      full_name: v.full_name,
      father_name: v.father_name,
      gender: v.gender,
      cnic: v.cnic,
      phone: v.phone,
      email: v.email,
      info_submitted_at: new Date().toISOString(),
    })
    .eq("id", existing.id)
    .is("info_submitted_at", null)
    .select("id");
  if (error) return failure(error);
  if (!done?.length) return { error: `${v.roll_no} has already submitted the form.`, field: "roll_no" };

  const loginEmailed = await autoSendStudentLogin(db, v.roll_no);
  revalidatePath("/dashboard", "layout");
  const c = existing.class;
  return { ok: { name: v.full_name, roll: v.roll_no, department: c.department.name, section: c.section, batch: c.batch.name, loginEmailed } };
}

// ---------- Public: find yourself on the class list ---------------------------

const LOOKUP_SELECT =
  "id, roll_no, full_name, status, info_submitted_at, class:classes(section, department:departments(code, name, is_locked), batch:batches(name))";
interface LookupRow {
  id: string;
  roll_no: string;
  full_name: string;
  status: string;
  info_submitted_at: string | null;
  class: { section: string | null; department: { code: string; name: string; is_locked: boolean }; batch: { name: string } };
}

// Common name parts that don't identify a person
const NAME_FILLERS = new Set(["muhammad", "mohammad", "mohammed", "muhammed", "md", "m", "syed", "sayed", "bibi", "khan", "ullah", "ul", "un", "ur"]);
const nameWords = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !NAME_FILLERS.has(w));

function editDistance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

/** Same person? At least one distinctive name word in common (allows small spelling differences). */
function namesMatch(onList: string, typed: string) {
  const a = nameWords(onList);
  const b = nameWords(typed);
  if (!a.length || !b.length) return true; // nothing distinctive to compare
  const close = (x: string, y: string) =>
    x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y.slice(0, 4)) || y.startsWith(x.slice(0, 4)) || editDistance(x, y) <= 2));
  return a.some((x) => b.some((y) => close(x, y)));
}

/** Where a student who isn't on the list goes: department from the roll prefix, batch from the intake, section from the number. */
async function newPlacement(roll: string) {
  const [code, intake] = roll.split("-") as [string, string, string];
  const db = createAdminClient();
  const [{ data: dept }, { data: batch }] = await Promise.all([
    db.from("departments").select("id, code, name, is_locked, has_sections").eq("code", code).maybeSingle(),
    db.from("batches").select("id, name").eq("intake_code", intake).maybeSingle(),
  ]);
  if (!dept || dept.is_locked || !batch) return null;
  const section = dept.has_sections ? sectionForRoll(roll) : null;
  return {
    code: dept.code as string,
    department: dept.name as string,
    section,
    batch: batch.name as string,
    /** Creates the class if needed (with the department's courses) and returns its id. */
    ensureClass: async () => {
      const placement = await ensureClasses(db, batch.id, [{ departmentId: dept.id, section }]);
      const id = placement.classIdOf(dept.id, section);
      if (placement.error || !id) {
        console.error("student info form placement:", placement.error);
        return null;
      }
      await mirrorCourses(db, batch.id, [dept.id]);
      return id;
    },
  };
}

/** A student deleted by staff so they can fill in the form again: the class they were in. */
async function reentryFor(roll: string) {
  const { data, error } = await createAdminClient()
    .from("form_reentry")
    .select("class_id, class:classes(section, department:departments(code, name, is_locked), batch:batches(name))")
    .eq("roll_no", roll)
    .maybeSingle();
  if (error) {
    if (!/form_reentry/.test(error.message)) console.error("form_reentry:", error.message);
    return null;
  }
  const r = data as unknown as { class_id: string; class: LookupRow["class"] | null } | null;
  if (!r?.class || r.class.department.is_locked) return null;
  return { class_id: r.class_id, code: r.class.department.code, department: r.class.department.name, section: r.class.section, batch: r.class.batch.name };
}

export type RollLookup =
  | { status: "found"; roll: string; name: string; code: string; department: string; section: string | null; batch: string }
  | { status: "reentry"; roll: string; code: string; department: string; section: string | null; batch: string }
  | { status: "new"; roll: string; code: string; department: string; section: string | null; batch: string }
  | { status: "submitted"; roll: string; name: string }
  | { status: "not_found"; roll: string }
  | { status: "error"; roll: string }
  | { status: "invalid" };

/** Public: who is this roll number? Shows only name, department, section and batch. */
export async function lookupRoll(input: string): Promise<RollLookup> {
  const roll = normalizeRoll(input ?? "");
  if (!roll) return { status: "invalid" };
  const { data, error } = await createAdminClient().from("students").select(LOOKUP_SELECT).eq("roll_no", roll).maybeSingle();
  if (error) {
    console.error("lookupRoll:", error.message);
    return { status: "error", roll };
  }
  const s = data as unknown as LookupRow | null;
  if (!s) {
    const re = await reentryFor(roll);
    if (re) return { status: "reentry", roll, code: re.code, department: re.department, section: re.section, batch: re.batch };
    const nw = await newPlacement(roll);
    if (nw) return { status: "new", roll, code: nw.code, department: nw.department, section: nw.section, batch: nw.batch };
    return { status: "not_found", roll };
  }
  if (s.status !== "active" || s.class.department.is_locked) return { status: "not_found", roll };
  if (s.info_submitted_at) return { status: "submitted", roll, name: s.full_name };
  return {
    status: "found",
    roll,
    name: s.full_name,
    code: s.class.department.code,
    department: s.class.department.name,
    section: s.class.section,
    batch: s.class.batch.name,
  };
}

/** Public: a department's class list (roll + name only) so students can find their own roll number. */
export async function departmentList(code: string): Promise<{ roll: string; name: string; section: string | null; done: boolean }[]> {
  const clean = String(code ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);
  if (!clean) return [];
  const db = createAdminClient();
  const { data: dept } = await db.from("departments").select("id, is_locked").eq("code", clean).maybeSingle();
  if (!dept || dept.is_locked) return [];
  const { data: classes } = await db.from("classes").select("id, section").eq("department_id", dept.id);
  const sectionOf = new Map((classes ?? []).map((c) => [c.id as string, c.section as string | null]));
  if (!sectionOf.size) return [];
  const { data } = await db
    .from("students")
    .select("roll_no, full_name, class_id, info_submitted_at")
    .eq("status", "active")
    .in("class_id", [...sectionOf.keys()])
    .limit(2000);
  return (data ?? [])
    .map((r) => ({ roll: r.roll_no as string, name: r.full_name as string, section: sectionOf.get(r.class_id as string) ?? null, done: !!r.info_submitted_at }))
    .sort((a, b) => a.roll.localeCompare(b.roll, undefined, { numeric: true }));
}

function failure(error: { code?: string; message: string }): InfoFormState {
  if (error.code === "23505") {
    if (/email/i.test(error.message)) return { error: "This email is already used by another student.", field: "email" };
    return { error: "This roll number has already submitted the form.", field: "roll_no" };
  }
  if (error.code === "23514") return { error: "Please check your details and try again." };
  console.error("student info form:", error.message);
  return { error: NOT_READY };
}

/**
 * Staff: wipe what the student typed in the form (email, CNIC, mobile) so they
 * fill it in again. The student stays on the class list with their attendance.
 */
export async function clearFormData(studentId: string): Promise<{ error?: string }> {
  const { supabase } = await assertStaff();
  const { data, error } = await supabase
    .from("students")
    .update({ email: null, cnic: null, phone: null, info_submitted_at: null })
    .eq("id", studentId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "You can only change students in your own classes." };
  revalidatePath("/dashboard", "layout");
  return {};
}

// ---------- Staff: correct a student's details ----------------------------

const editSchema = z.object({
  roll_no: z.string().transform((v, ctx) => {
    const r = normalizeRoll(v);
    if (!r) {
      ctx.addIssue({ code: "custom", message: "Enter the complete roll number, e.g. CAR-F26-01" });
      return z.NEVER;
    }
    return r;
  }),
  full_name: z.string().trim().min(2, "Enter the full name").max(80),
  father_name: z.string().trim().max(80),
  gender: z.enum(["male", "female", ""]),
  cnic: z.string().transform((v, ctx) => {
    const d = v.replace(/\D/g, "");
    if (!d) return "";
    if (d.length !== 13) {
      ctx.addIssue({ code: "custom", message: "CNIC / B-Form must have 13 digits" });
      return z.NEVER;
    }
    return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
  }),
  phone: z.string().transform((v, ctx) => {
    let d = v.replace(/\D/g, "");
    if (!d) return "";
    if (d.startsWith("92") && d.length === 12) d = `0${d.slice(2)}`;
    if (!/^03\d{9}$/.test(d)) {
      ctx.addIssue({ code: "custom", message: "Mobile number should look like 0300-1234567" });
      return z.NEVER;
    }
    return `${d.slice(0, 4)}-${d.slice(4)}`;
  }),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email").max(120)]),
});

export type EditInfoState = { error?: string; field?: string; ok?: string } | undefined;

/**
 * Staff fix what a student typed. Changing the roll number moves the student
 * to that roll's department / batch / section. Teachers can only edit (and
 * move students into) their own classes — enforced by the database.
 */
export async function updateStudentDetails(studentId: string, _: EditInfoState, fd: FormData): Promise<EditInfoState> {
  const { supabase, profile } = await assertStaff();
  const parsed = editSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue?.message, field: issue?.path[0]?.toString() };
  }
  const v = parsed.data;

  const { data: current, error: cErr } = await supabase.from("students").select("roll_no, class_id, email, user_id").eq("id", studentId).maybeSingle();
  if (cErr) return { error: cErr.message };
  if (!current) return { error: "Student not found." };

  let classId = current.class_id as string;
  let moved = "";
  if (v.roll_no !== current.roll_no) {
    const [code, intake] = v.roll_no.split("-") as [string, string, string];
    const [{ data: dept }, { data: batch }] = await Promise.all([
      supabase.from("departments").select("id, name, has_sections").eq("code", code).maybeSingle(),
      supabase.from("batches").select("id, name").eq("intake_code", intake).maybeSingle(),
    ]);
    if (!dept) return { error: `“${code}” is not a department code.`, field: "roll_no" };
    if (!batch) return { error: `Batch “${intake}” was not found.`, field: "roll_no" };
    const section = dept.has_sections ? sectionForRoll(v.roll_no) : null;
    const placement = await ensureClasses(supabase, batch.id, [{ departmentId: dept.id, section }]);
    const target = placement.classIdOf(dept.id, section);
    if (placement.error || !target) return { error: placement.error ?? "Could not find the class for this roll number." };
    if (profile.role === "admin") await mirrorCourses(supabase, batch.id, [dept.id]);
    if (target !== classId) moved = ` Moved to ${dept.name}${section ? ` Section ${section}` : ""}.`;
    classId = target;
  }

  const { data: saved, error } = await supabase
    .from("students")
    .update({
      roll_no: v.roll_no,
      class_id: classId,
      full_name: v.full_name.replace(/\s+/g, " "),
      father_name: v.father_name.replace(/\s+/g, " ") || null,
      gender: v.gender || null,
      cnic: v.cnic || null,
      phone: v.phone || null,
      email: v.email || null,
    })
    .eq("id", studentId)
    .select("id");
  if (error) {
    if (error.code === "23505") {
      return /email/i.test(error.message)
        ? { error: "Another student already uses this email.", field: "email" }
        : { error: `${v.roll_no} already belongs to another student.`, field: "roll_no" };
    }
    if (error.code === "23514") return { error: "Please check the CNIC and email format." };
    if (error.code === "42501") return { error: "You can only edit students in your own classes." };
    return { error: error.message };
  }
  if (!saved?.length) return { error: "You can only edit students in your own classes." };

  // Their login is their email: keep it in step, or auto-send one if they don't have a login yet
  if (current.user_id && v.email && v.email !== (current.email ?? "")) {
    const { error: aErr } = await createAdminClient().auth.admin.updateUserById(current.user_id as string, { email: v.email, email_confirm: true });
    if (aErr) return { ok: `Saved, but the login email couldn’t be changed: ${aErr.message}` };
  } else if (!current.user_id && v.email) {
    await autoSendStudentLogin(createAdminClient(), v.roll_no);
  }

  revalidatePath("/dashboard", "layout");
  return { ok: `Saved.${moved}` };
}
