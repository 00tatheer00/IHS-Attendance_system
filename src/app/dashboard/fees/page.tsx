import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/queries";
import { PageHeader } from "@/components/common/page-header";
import { FeesPanel, type AdminFeeRow } from "./fees-panel";

export const metadata: Metadata = { title: "Fees & Remaining Dues" };

export default async function FeesPage() {
  const { profile } = await requireStaff();
  if (profile.role !== "admin") redirect("/dashboard");

  const admin = createAdminClient();
  const [fees, { data: departments }, { data: batches }] = await Promise.all([
    fetchAll<AdminFeeRow>((a, b) =>
      admin
        .from("student_fees")
        .select(
          "id, title, fee_type, amount, due_date, status, slip_path, reject_reason, receipt_no, student:students!inner(id, roll_no, full_name, class:classes(section, department:departments(code, name), batch:batches(name)))",
        )
        .order("created_at", { ascending: false })
        .range(a, b) as unknown as PromiseLike<{ data: AdminFeeRow[] | null; error: unknown }>,
    ),
    admin.from("departments").select("id, code, name").order("code"),
    admin.from("batches").select("id, name").order("created_at"),
  ]);

  return (
    <>
      <PageHeader
        title="Fees & Remaining Dues"
        description="Assign semester or examination fees, verify uploaded slips, and track remaining dues."
      />
      <FeesPanel
        fees={fees}
        departments={departments ?? []}
        batches={batches ?? []}
      />
    </>
  );
}
