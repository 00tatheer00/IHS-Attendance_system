import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/common/page-header";
import { FeesPanel, type AdminFeeRow } from "./fees-panel";

export const metadata: Metadata = { title: "Fees & Remaining Dues" };

export default async function FeesPage() {
  const { profile } = await requireStaff();
  if (profile.role !== "admin") redirect("/dashboard");

  const admin = createAdminClient();
  const [{ data: fees }, { data: departments }, { data: batches }] = await Promise.all([
    admin
      .from("student_fees")
      .select(
        "id, title, fee_type, amount, due_date, status, slip_path, reject_reason, receipt_no, student:students!inner(id, roll_no, full_name, class:classes(section, department:departments(code, name), batch:batches(name)))",
      )
      .order("created_at", { ascending: false })
      .limit(1000),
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
        fees={(fees ?? []) as unknown as AdminFeeRow[]}
        departments={departments ?? []}
        batches={batches ?? []}
      />
    </>
  );
}
