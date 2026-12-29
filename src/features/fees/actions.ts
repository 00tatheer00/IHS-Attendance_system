"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertStaff, getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

const MAX_SLIP_BYTES = 300 * 1024; // 300 KB hard limit to keep Supabase Storage lean
const ALLOWED_MIME = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

async function assertAdmin() {
  const viewer = await assertStaff();
  if (viewer.profile.role !== "admin") throw new Error("Only an administrator can manage fees and roll slips.");
  return viewer;
}

const planSchema = z.object({
  title: z.string().trim().min(2, "Enter a fee title").max(100),
  fee_type: z.enum(["semester", "examination"]),
  amount: z.coerce.number().int().min(1, "Amount must be greater than 0").max(1000000),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  department_id: z.string().uuid().optional().or(z.literal("")),
  batch_id: z.string().uuid().optional().or(z.literal("")),
});

/** Admin: creates a fee plan and assigns it to matching active students. */
export async function createFeePlanAndAssign(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const viewer = await assertAdmin();
  const parsed = planSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const { title, fee_type, amount, due_date, department_id, batch_id } = parsed.data;
  const admin = createAdminClient();

  const { data: plan, error: planErr } = await admin
    .from("fee_plans")
    .insert({
      title,
      fee_type,
      amount,
      due_date: due_date || null,
      department_id: department_id || null,
      batch_id: batch_id || null,
      created_by: viewer.userId,
    })
    .select("id")
    .single();
  if (planErr || !plan) return { error: planErr?.message ?? "Could not create fee plan." };

  let classQuery = admin.from("classes").select("id");
  if (department_id) classQuery = classQuery.eq("department_id", department_id);
  if (batch_id) classQuery = classQuery.eq("batch_id", batch_id);
  const { data: classes } = await classQuery;
  const classIds = (classes ?? []).map((c) => c.id as string);
  if (!classIds.length) return { error: "No matching classes found." };

  const { data: students, error: stuErr } = await admin
    .from("students")
    .select("id")
    .eq("status", "active")
    .in("class_id", classIds);
  if (stuErr) return { error: stuErr.message };
  if (!students?.length) return { error: "No active students found in the selected scope." };

  const rows = students.map((s) => ({
    student_id: s.id as string,
    fee_plan_id: plan.id as string,
    title,
    fee_type,
    amount,
    due_date: due_date || null,
    status: "unpaid",
  }));

  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await admin
      .from("student_fees")
      .upsert(rows.slice(i, i + 200), { onConflict: "student_id,fee_plan_id", ignoreDuplicates: true });
    if (error) return { error: error.message };
  }

  revalidatePath("/dashboard/fees");
  revalidatePath("/portal", "layout");
  return { ok: `Fee assigned to ${rows.length} student${rows.length === 1 ? "" : "s"}.` };
}

/** Admin: marks a student's fee as paid (generates a receipt number). */
export async function markFeePaid(feeId: string): Promise<{ error?: string }> {
  const viewer = await assertAdmin();
  const admin = createAdminClient();
  const receipt = `IHS-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
  const { error } = await admin
    .from("student_fees")
    .update({
      status: "paid",
      reject_reason: null,
      receipt_no: receipt,
      paid_at: new Date().toISOString(),
      verified_by: viewer.userId,
    })
    .eq("id", feeId);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard/roll-slips");
  revalidatePath("/portal", "layout");
  return {};
}

/** Admin: marks multiple selected fees as paid at once. */
export async function markFeesPaidBulk(feeIds: string[]): Promise<{ error?: string; updated?: number }> {
  const viewer = await assertAdmin();
  const ids = [...new Set(feeIds)].filter(Boolean);
  if (!ids.length) return { error: "Select at least one fee record." };
  const admin = createAdminClient();
  const now = new Date().toISOString();
  const stamp = Date.now().toString().slice(-6);
  let updated = 0;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]!;
    const receipt = `IHS-${stamp}-${String(i + 1).padStart(3, "0")}`;
    const { error } = await admin
      .from("student_fees")
      .update({
        status: "paid",
        reject_reason: null,
        receipt_no: receipt,
        paid_at: now,
        verified_by: viewer.userId,
      })
      .eq("id", id)
      .neq("status", "paid");
    if (!error) updated += 1;
  }
  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard/roll-slips");
  revalidatePath("/portal", "layout");
  return { updated };
}

/** Admin: rejects a student's uploaded slip so they can re-upload. */
export async function rejectFeeSlip(feeId: string, reason: string): Promise<{ error?: string }> {
  const viewer = await assertAdmin();
  const clean = reason.trim().slice(0, 200);
  if (!clean) return { error: "Enter a rejection reason." };
  const admin = createAdminClient();
  const { error } = await admin
    .from("student_fees")
    .update({
      status: "rejected",
      reject_reason: clean,
      verified_by: viewer.userId,
    })
    .eq("id", feeId);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/fees");
  revalidatePath("/portal", "layout");
  return {};
}

/** Admin: deletes a single fee record (and its slip image from storage). */
export async function deleteFeeRecord(feeId: string): Promise<{ error?: string }> {
  await assertAdmin();
  const admin = createAdminClient();
  const { data: prev } = await admin.from("student_fees").select("slip_path").eq("id", feeId).maybeSingle();
  const { error } = await admin.from("student_fees").delete().eq("id", feeId);
  if (error) return { error: error.message };
  if (prev?.slip_path) await admin.storage.from("fee-slips").remove([prev.slip_path as string]);
  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard/roll-slips");
  revalidatePath("/portal", "layout");
  return {};
}

/** Admin: removes stored slip images for already-paid fees to free Supabase storage. */
export async function clearVerifiedSlipImages(): Promise<{ error?: string; cleared?: number }> {
  await assertAdmin();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("student_fees")
    .select("id, slip_path")
    .eq("status", "paid")
    .not("slip_path", "is", null)
    .limit(500);
  if (error) return { error: error.message };
  const items = (data ?? []) as { id: string; slip_path: string }[];
  if (!items.length) return { cleared: 0 };

  const paths = items.map((i) => i.slip_path);
  const { error: rmErr } = await admin.storage.from("fee-slips").remove(paths);
  if (rmErr) return { error: rmErr.message };

  const { error: updErr } = await admin
    .from("student_fees")
    .update({ slip_path: null })
    .in("id", items.map((i) => i.id));
  if (updErr) return { error: updErr.message };

  revalidatePath("/dashboard/fees");
  return { cleared: items.length };
}

/** Student: uploads a compressed fee slip image (<= 300 KB). Replaces any previous slip. */
export async function uploadFeeSlip(feeId: string, fd: FormData): Promise<{ error?: string }> {
  const viewer = await getViewer();
  if (!viewer || viewer.profile.role !== "student") return { error: "Not allowed." };

  const file = fd.get("slip");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a slip image to upload." };
  const ext = ALLOWED_MIME.get(file.type);
  if (!ext) return { error: "Only JPG, PNG, or WebP images are allowed." };
  if (file.size > MAX_SLIP_BYTES) return { error: "Image must be 300 KB or smaller." };

  const admin = createAdminClient();
  const { data: student } = await admin.from("students").select("id").eq("user_id", viewer.userId).maybeSingle();
  if (!student) return { error: "Student record not found." };

  const { data: fee } = await admin
    .from("student_fees")
    .select("id, student_id, status, slip_path")
    .eq("id", feeId)
    .maybeSingle();
  if (!fee || fee.student_id !== student.id) return { error: "Fee record not found." };
  if (fee.status === "paid") return { error: "This fee is already paid." };

  const path = `${student.id}/${fee.id}.${ext}`;
  if (fee.slip_path && fee.slip_path !== path) {
    await admin.storage.from("fee-slips").remove([fee.slip_path as string]);
  }

  const buf = new Uint8Array(await file.arrayBuffer());
  const { error: upErr } = await admin.storage.from("fee-slips").upload(path, buf, {
    contentType: file.type,
    upsert: true,
  });
  if (upErr) return { error: upErr.message };

  const { error: updErr } = await admin
    .from("student_fees")
    .update({
      status: "pending",
      slip_path: path,
      slip_uploaded_at: new Date().toISOString(),
      reject_reason: null,
    })
    .eq("id", fee.id);
  if (updErr) return { error: updErr.message };

  revalidatePath("/portal", "layout");
  revalidatePath("/dashboard/fees");
  return {};
}

// ---------- Exam Schedules (Datesheet for Roll No Slips) ----------

const scheduleSchema = z.object({
  title: z.string().trim().min(2, "Enter exam title").max(120),
  session_label: z.string().trim().max(60).optional(),
  department_id: z.string().uuid("Choose a department"),
  batch_id: z.string().uuid("Choose a batch"),
  section: z.enum(["", "A", "B"]).optional(),
  instructions: z.string().trim().max(600).optional(),
});

export async function createExamSchedule(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const viewer = await assertAdmin();
  const parsed = scheduleSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const admin = createAdminClient();
  const { error } = await admin.from("exam_schedules").insert({
    title: parsed.data.title,
    session_label: parsed.data.session_label || null,
    department_id: parsed.data.department_id,
    batch_id: parsed.data.batch_id,
    section: parsed.data.section || null,
    instructions: parsed.data.instructions || null,
    created_by: viewer.userId,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/roll-slips");
  revalidatePath("/portal/roll-slip");
  return { ok: "Exam schedule created." };
}

const scheduleItemSchema = z.object({
  schedule_id: z.string().uuid(),
  subject_id: z.string().uuid("Choose a subject"),
  exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid exam date"),
  time_label: z.string().trim().min(2, "Enter exam time").max(40),
  room: z.string().trim().max(40).optional(),
});

export async function addExamScheduleItem(_: unknown, fd: FormData): Promise<{ error?: string }> {
  await assertAdmin();
  const parsed = scheduleItemSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const admin = createAdminClient();
  const { error } = await admin.from("exam_schedule_items").insert({
    schedule_id: parsed.data.schedule_id,
    subject_id: parsed.data.subject_id,
    exam_date: parsed.data.exam_date,
    time_label: parsed.data.time_label,
    room: parsed.data.room || null,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/roll-slips");
  revalidatePath("/portal/roll-slip");
  return {};
}

export async function deleteExamScheduleItem(id: string): Promise<{ error?: string }> {
  await assertAdmin();
  const { error } = await createAdminClient().from("exam_schedule_items").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/roll-slips");
  revalidatePath("/portal/roll-slip");
  return {};
}

export async function deleteExamSchedule(id: string): Promise<{ error?: string }> {
  await assertAdmin();
  const { error } = await createAdminClient().from("exam_schedules").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/roll-slips");
  revalidatePath("/portal/roll-slip");
  return {};
}
