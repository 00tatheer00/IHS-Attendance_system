"use server";
import { invalidatePublic } from "@/lib/public";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { assertStaff, getViewer, isOwner } from "@/lib/auth";
import { todayPK } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/server";
import { notifyClassStarted, notifyStudentsAttendance } from "@/lib/push/send";

async function sessionCourseLabel(sessionId: string): Promise<string | undefined> {
  const { data } = await createAdminClient()
    .from("sessions")
    .select("offering:course_offerings(subject:subjects(code), class:classes(section, department:departments(code)))")
    .eq("id", sessionId)
    .maybeSingle();
  const o = (data as unknown as {
    offering?: { subject: { code: string }; class: { section: string | null; department: { code: string } } };
  } | null)?.offering;
  if (!o) return undefined;
  return `${o.subject.code} · ${o.class.department.code}${o.class.section ? `-${o.class.section}` : ""}`;
}

const startSchema = z.object({
  offering_id: z.string().uuid("Choose a course"),
  topic: z.string().trim().max(120).optional(),
  session_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Start a class: creates an open session and goes to the scanner or P/A roster. */
export async function startSession(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const { supabase } = await assertStaff();
  const parsed = startSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const today = todayPK();
  const sessionDate = parsed.data.session_date || today;
  const { data, error } = await supabase
    .from("sessions")
    .insert({
      offering_id: parsed.data.offering_id,
      topic: parsed.data.topic || null,
      session_date: sessionDate,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  if (sessionDate >= today) {
    void notifyClassStarted(createAdminClient(), data.id as string, parsed.data.offering_id).catch(() => {});
  }
  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  redirect(fd.get("after") === "roster" ? `/dashboard/sessions/${data.id}` : `/scan/${data.id}`);
}

export async function closeSession(sessionId: string): Promise<{ error?: string; absent?: number }> {
  const { supabase } = await assertStaff();
  const { data, error } = await supabase.rpc("close_session", { p_session: sessionId });
  if (error) return { error: error.message };
  const absent = data as number;
  if (absent > 0) {
    void (async () => {
      const admin = createAdminClient();
      const [courseLabel, { data: absentees }] = await Promise.all([
        sessionCourseLabel(sessionId),
        admin.from("attendance").select("student_id").eq("session_id", sessionId).eq("status", "absent").eq("method", "auto"),
      ]);
      if (absentees?.length) {
        await notifyStudentsAttendance(
          admin,
          absentees.map((a) => ({ studentId: a.student_id as string, status: "absent" as const, courseLabel })),
        );
      }
    })().catch(() => {});
  }
  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  return { absent };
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
  void (async () => {
    const courseLabel = await sessionCourseLabel(p.data.session);
    await notifyStudentsAttendance(createAdminClient(), [{ studentId: p.data.student, status: p.data.status, courseLabel }]);
  })().catch(() => {});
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

// ---------- Scanner: save scans through the server --------------------------

export type ScanSaveResult = "ok" | "auth" | "retry" | { reject: string };

const scanSchema = z.array(
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("qr"), session: z.string().uuid(), token: z.string().min(1).max(64), at: z.string() }),
    z.object({ kind: z.literal("manual"), session: z.string().uuid(), student: z.string().uuid(), at: z.string() }),
  ]),
).max(200);

/**
 * Saves scanner marks with the signed-in teacher's server session (the proxy
 * keeps it fresh), instead of the browser's own token which can expire or be
 * revoked mid-class. Only a real answer from the database rejects a mark;
 * sign-in or server problems keep it queued on the phone for a retry.
 */
export async function saveScans(input: unknown): Promise<ScanSaveResult[]> {
  const marks = scanSchema.safeParse(input);
  if (!marks.success) return [];
  const viewer = await getViewer();
  if (!viewer || viewer.profile.role === "student") return marks.data.map(() => "auth" as const);
  const { supabase } = viewer;

  const out: ScanSaveResult[] = [];
  const presentIds: string[] = [];
  for (const m of marks.data) {
    const { data, error } =
      m.kind === "qr"
        ? await supabase.rpc("mark_attendance", { p_session: m.session, p_token: m.token, p_marked_at: m.at })
        : await supabase.rpc("set_attendance_status", { p_session: m.session, p_student: m.student, p_status: "present", p_note: null });
    if (error) {
      if (/jwt|token|expired|not authenticated|401/i.test(`${error.code} ${error.message}`)) out.push("auth");
      else if (error.code === "42501") out.push({ reject: "You can't take attendance for this class." });
      else if (/fetch|network|timeout|5\d\d|connection/i.test(`${error.code} ${error.message}`)) out.push("retry");
      else out.push({ reject: error.message });
      continue;
    }
    const result = (data as { result?: string; student?: { id?: string } } | null);
    if (m.kind === "qr" && result?.result && !["marked", "already"].includes(result.result)) out.push({ reject: result.result });
    else {
      out.push("ok");
      const sid = m.kind === "manual" ? m.student : result?.student?.id;
      if (sid && (m.kind === "manual" || result?.result === "marked")) presentIds.push(sid);
    }
  }
  if (out.some((r) => r === "ok")) {
    if (presentIds.length) {
      void (async () => {
        const courseLabel = await sessionCourseLabel(marks.data[0]!.session);
        await notifyStudentsAttendance(
          createAdminClient(),
          presentIds.map((studentId) => ({ studentId, status: "present" as const, courseLabel })),
        );
      })().catch(() => {});
    }
    revalidatePath(`/dashboard/sessions/${marks.data[0]!.session}`);
    invalidatePublic("attendance");
  }
  return out;
}

// ---------- Duplicate a class (double period) -------------------------------

const duplicateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Choose a start time"),
});

/**
 * Double period: a finished class is copied as a second class at the given
 * date/time (Pakistan time) with the same attendance, so it counts twice.
 */
export async function duplicateSession(sessionId: string, input: { date: string; time: string }): Promise<{ error?: string; id?: string }> {
  const { supabase } = await assertStaff();
  const p = duplicateSchema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message };

  const { data: orig, error: oErr } = await supabase.from("sessions").select("offering_id, status, topic, started_at").eq("id", sessionId).maybeSingle();
  if (oErr) return { error: oErr.message };
  if (!orig) return { error: "Class not found." };
  if (orig.status === "open") return { error: "Finish this class first, then duplicate it." };
  if (orig.status === "cancelled") return { error: "A cancelled class can’t be duplicated." };

  const startedAt = new Date(`${p.data.date}T${p.data.time}:00+05:00`);
  if (Number.isNaN(startedAt.getTime())) return { error: "Invalid date or time." };
  if (startedAt.getTime() > Date.now() + 60_000) return { error: "That time is in the future." };
  if (Math.abs(startedAt.getTime() - Date.parse(orig.started_at as string)) < 60_000) return { error: "Pick a different time from the original class." };

  // Not twice at the same time
  const { count: clash } = await supabase
    .from("sessions")
    .select("id", { count: "exact", head: true })
    .eq("offering_id", orig.offering_id)
    .eq("started_at", startedAt.toISOString());
  if (clash) return { error: "This course already has a class at that time." };

  const { data: marks, error: mErr } = await supabase.from("attendance").select("student_id, status, method, note").eq("session_id", sessionId);
  if (mErr) return { error: mErr.message };

  const { data: created, error: cErr } = await supabase
    .from("sessions")
    .insert({
      offering_id: orig.offering_id,
      session_date: p.data.date,
      started_at: startedAt.toISOString(),
      closed_at: startedAt.toISOString(),
      status: "closed",
      topic: orig.topic ? `${orig.topic} (2nd period)` : "2nd period",
    })
    .select("id")
    .single();
  if (cErr || !created) return { error: cErr?.message ?? "Could not create the class." };

  if (marks?.length) {
    const { error: aErr } = await supabase.from("attendance").insert(
      marks.map((m) => ({ session_id: created.id, student_id: m.student_id, status: m.status, method: m.method, note: m.note, marked_at: startedAt.toISOString() })),
    );
    if (aErr) {
      // Undo the empty copy (teachers can't delete classes themselves)
      await createAdminClient().from("sessions").delete().eq("id", created.id);
      return { error: `Could not copy the attendance: ${aErr.message}` };
    }
  }

  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  return { id: created.id as string };
}
