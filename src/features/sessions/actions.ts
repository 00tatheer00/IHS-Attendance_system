"use server";
import { invalidatePublic } from "@/lib/public";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { assertStaff, isOwner } from "@/lib/auth";
import { todayPK } from "@/lib/format";

const startSchema = z.object({
  offering_id: z.string().uuid("Choose a course"),
  topic: z.string().trim().max(120).optional(),
  session_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Start a class: creates an open session and goes straight to the scanner. */
export async function startSession(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const { supabase } = await assertStaff();
  const parsed = startSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { data, error } = await supabase
    .from("sessions")
    .insert({
      offering_id: parsed.data.offering_id,
      topic: parsed.data.topic || null,
      session_date: parsed.data.session_date || todayPK(),
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  redirect(`/scan/${data.id}`);
}

export async function closeSession(sessionId: string): Promise<{ error?: string; absent?: number }> {
  const { supabase } = await assertStaff();
  const { data, error } = await supabase.rpc("close_session", { p_session: sessionId });
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  return { absent: data as number };
}

export async function reopenSession(sessionId: string): Promise<{ error?: string }> {
  const { supabase } = await assertStaff();
  const { error } = await supabase.rpc("reopen_session", { p_session: sessionId });
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  return {};
}

export async function cancelSession(sessionId: string): Promise<{ error?: string }> {
  const { supabase } = await assertStaff();
  const { error } = await supabase.from("sessions").update({ status: "cancelled", closed_at: new Date().toISOString() }).eq("id", sessionId);
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  return {};
}

export async function deleteSession(sessionId: string): Promise<{ error?: string }> {
  const { supabase } = await assertStaff();
  if (!(await isOwner())) return { error: "Only the system owner can delete attendance." };
  const { error } = await supabase.from("sessions").delete().eq("id", sessionId);
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  redirect("/dashboard/sessions");
}

const statusSchema = z.object({
  session: z.string().uuid(),
  student: z.string().uuid(),
  status: z.enum(["present", "absent", "excused"]),
  note: z.string().trim().max(200).optional(),
});

export async function setAttendance(input: z.infer<typeof statusSchema>): Promise<{ error?: string }> {
  const { supabase } = await assertStaff();
  const p = statusSchema.safeParse(input);
  if (!p.success) return { error: "Invalid input." };
  const { error } = await supabase.rpc("set_attendance_status", {
    p_session: p.data.session,
    p_student: p.data.student,
    p_status: p.data.status,
    p_note: p.data.note || null,
  });
  if (error) return { error: error.message };
  revalidatePath(`/dashboard/sessions/${p.data.session}`);
  invalidatePublic("attendance");
  return {};
}

// ---------- Admin: delete a whole day for a department --------------------

const dayRefSchema = z.object({
  department_id: z.string().uuid("Choose a department"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
});

export interface DaySession {
  id: string;
  course: string;
  status: string;
  marked: number;
}

/** Sessions held for a department on one date (owner only). Throws for anyone else. */
async function sessionsForDay(input: { department_id: string; date: string }) {
  const viewer = await assertStaff();
  if (!(await isOwner())) throw new Error("Only the system owner can delete attendance.");
  const p = dayRefSchema.safeParse(input);
  if (!p.success) return { viewer, error: p.error.issues[0]?.message, sessions: [] as DaySession[] };

  const { supabase } = viewer;
  const { data: classes, error: cErr } = await supabase.from("classes").select("id").eq("department_id", p.data.department_id);
  if (cErr) return { viewer, error: cErr.message, sessions: [] };
  const classIds = (classes ?? []).map((c) => c.id as string);
  if (!classIds.length) return { viewer, sessions: [] };

  const { data: offerings, error: oErr } = await supabase.from("course_offerings").select("id").in("class_id", classIds);
  if (oErr) return { viewer, error: oErr.message, sessions: [] };
  const offeringIds = (offerings ?? []).map((o) => o.id as string);
  if (!offeringIds.length) return { viewer, sessions: [] };

  const { data: rows, error: sErr } = await supabase
    .from("sessions")
    .select("id, status, offering:course_offerings(subject:subjects(code), class:classes(section, department:departments(code))), attendance(count)")
    .eq("session_date", p.data.date)
    .in("offering_id", offeringIds);
  if (sErr) return { viewer, error: sErr.message, sessions: [] };

  type Row = {
    id: string;
    status: string;
    offering: { subject: { code: string }; class: { section: string | null; department: { code: string } } };
    attendance: { count: number }[];
  };
  const sessions: DaySession[] = ((rows ?? []) as unknown as Row[]).map((s) => ({
    id: s.id,
    course: `${s.offering.subject.code} · ${s.offering.class.department.code}${s.offering.class.section ? `-${s.offering.class.section}` : ""}`,
    status: s.status,
    marked: s.attendance[0]?.count ?? 0,
  }));
  return { viewer, sessions };
}

/** Preview of what deleteDayAttendance would remove. */
export async function previewDayAttendance(input: { department_id: string; date: string }): Promise<{ error?: string; sessions?: DaySession[] }> {
  try {
    const { error, sessions } = await sessionsForDay(input);
    return error ? { error } : { sessions };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Permanently deletes every class held for a department on a date, with all its attendance (owner only). */
export async function deleteDayAttendance(input: { department_id: string; date: string }): Promise<{ error?: string; deleted?: number }> {
  try {
    const { viewer, error, sessions } = await sessionsForDay(input);
    if (error) return { error };
    if (!sessions.length) return { deleted: 0 };
    const { error: dErr, count } = await viewer.supabase
      .from("sessions")
      .delete({ count: "exact" })
      .in("id", sessions.map((s) => s.id));
    if (dErr) return { error: dErr.message };
    revalidatePath("/dashboard", "layout");
    invalidatePublic();
    return { deleted: count ?? sessions.length };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
