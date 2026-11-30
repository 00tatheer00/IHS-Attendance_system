"use server";
import { invalidatePublic } from "@/lib/public";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertStaff, isOwner } from "@/lib/auth";
import { getMyDepartmentIds } from "@/lib/queries";

const schema = z.object({
  subject_id: z.string().uuid("Choose a subject"),
  term_label: z.string().trim().min(1).max(40),
  class_ids: z.array(z.string().uuid()).min(1, "Choose at least one class"),
  teacher_id: z.string().uuid().optional(),
});

export async function createOfferings(input: z.infer<typeof schema>): Promise<{ error?: string; created?: number }> {
  const { supabase, userId, profile } = await assertStaff();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  // The owner can create courses for any teacher; everyone else only for themselves
  let teacherId = parsed.data.teacher_id;
  if (!teacherId || !(await isOwner())) {
    const { data: me } = await supabase.from("teachers").select("id").eq("user_id", userId).single();
    if (!me) return { error: "Your account is not linked to a teacher profile." };
    teacherId = me.id as string;
  }

  const { subject_id, term_label, class_ids } = parsed.data;
  if (profile.role !== "admin") {
    const mine = await getMyDepartmentIds(supabase, false);
    const { data: cls } = await supabase.from("classes").select("id, department_id").in("id", class_ids);
    if (!cls || cls.length !== class_ids.length || cls.some((c) => !mine?.has(c.department_id))) {
      return { error: "You can only add courses to classes in your own department." };
    }
  }
  const { data, error } = await supabase
    .from("course_offerings")
    .upsert(
      class_ids.map((class_id) => ({ subject_id, class_id, term_label, teacher_id: teacherId })),
      { onConflict: "subject_id,class_id,term_label", ignoreDuplicates: true },
    )
    .select("id");
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  return { created: data?.length ?? 0 };
}

export async function setOfferingActive(id: string, active: boolean) {
  const { supabase } = await assertStaff();
  const { error } = await supabase.from("course_offerings").update({ is_active: active }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  invalidatePublic();
  return {};
}
