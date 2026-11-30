"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ensureClasses, mirrorCourses } from "@/lib/class-placement";
import { sectionForRoll, studentFormOpen } from "@/config/institute";
import { normalizeRoll } from "./roll";

export type InfoFormState =
  | {
      error?: string;
      field?: string;
      /** What the student typed, so the form can be refilled after an error. */
      values?: Record<string, string>;
      ok?: { name: string; roll: string; department: string; section: string | null; batch: string };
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

/** Public: a student submits their own details once. Creates or completes their record in the right department. */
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
  const [code, intake] = v.roll_no.split("-") as [string, string, string];
  const db = createAdminClient();

  const [{ data: dept }, { data: batch }] = await Promise.all([
    db.from("departments").select("id, name, is_locked, has_sections").eq("code", code).maybeSingle(),
    db.from("batches").select("id, name").eq("intake_code", intake).maybeSingle(),
  ]);
  if (!dept) return { error: `“${code}” is not a department code. Check your roll number.`, field: "roll_no" };
  if (dept.is_locked) return { error: `${dept.name} is not taking this form yet.`, field: "roll_no" };
  if (!batch) return { error: `Batch “${intake}” was not found. Check your roll number.`, field: "roll_no" };

  // Already submitted for this roll number?
  const { data: existing, error: exErr } = await db
    .from("students")
    .select("id, info_submitted_at")
    .eq("roll_no", v.roll_no)
    .maybeSingle();
  if (exErr) {
    console.error("student info form:", exErr.message);
    return { error: NOT_READY };
  }
  if (existing?.info_submitted_at) {
    return { error: `${v.roll_no} has already submitted the form. If something is wrong, tell your teacher.`, field: "roll_no" };
  }

  // The same person can't submit under another roll number
  const [byEmail, byCnic, byName] = await Promise.all([
    db.from("students").select("roll_no").ilike("email", v.email.replace(/[\\%_]/g, "\\$&")).neq("roll_no", v.roll_no).limit(1),
    db.from("students").select("roll_no").eq("cnic", v.cnic).neq("roll_no", v.roll_no).limit(1),
    db
      .from("students")
      .select("roll_no")
      .ilike("full_name", v.full_name)
      .ilike("father_name", v.father_name)
      .not("info_submitted_at", "is", null)
      .neq("roll_no", v.roll_no)
      .limit(1),
  ]);
  if (byEmail.data?.length) return { error: `This email is already used by ${byEmail.data[0]!.roll_no}.`, field: "email" };
  if (byCnic.data?.length) return { error: `This CNIC is already registered with ${byCnic.data[0]!.roll_no}.`, field: "cnic" };
  if (byName.data?.length) return { error: `${v.full_name} has already submitted the form with roll number ${byName.data[0]!.roll_no}.`, field: "full_name" };

  const details = {
    full_name: v.full_name,
    father_name: v.father_name,
    gender: v.gender,
    cnic: v.cnic,
    phone: v.phone,
    email: v.email,
    info_submitted_at: new Date().toISOString(),
  };
  const section = dept.has_sections ? sectionForRoll(v.roll_no) : null;

  if (existing) {
    // Complete the record the institute already has (only if nobody submitted in the meantime)
    const { data: done, error } = await db.from("students").update(details).eq("id", existing.id).is("info_submitted_at", null).select("id");
    if (error) return failure(error);
    if (!done?.length) return { error: `${v.roll_no} has already submitted the form.`, field: "roll_no" };
  } else {
    // New student: place them in their department / batch / section automatically
    const placement = await ensureClasses(db, batch.id, [{ departmentId: dept.id, section }]);
    const classId = placement.classIdOf(dept.id, section);
    if (placement.error || !classId) {
      console.error("student info form placement:", placement.error);
      return { error: NOT_READY };
    }
    await mirrorCourses(db, batch.id, [dept.id]);
    const { error } = await db.from("students").insert({ roll_no: v.roll_no, class_id: classId, ...details });
    if (error) return failure(error);
  }

  revalidatePath("/dashboard", "layout");
  return { ok: { name: v.full_name, roll: v.roll_no, department: dept.name, section, batch: batch.name } };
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

/** Staff: let a student fill the form again (e.g. they made a mistake). */
export async function allowResubmit(studentId: string): Promise<{ error?: string }> {
  const { supabase } = await assertStaff();
  const { error } = await supabase.from("students").update({ info_submitted_at: null }).eq("id", studentId);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/student-data");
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

  const { data: current, error: cErr } = await supabase.from("students").select("roll_no, class_id").eq("id", studentId).maybeSingle();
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

  revalidatePath("/dashboard", "layout");
  return { ok: `Saved.${moved}` };
}
