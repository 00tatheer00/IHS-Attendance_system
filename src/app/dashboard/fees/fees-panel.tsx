"use client";
import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  Loader2Icon,
  PlusIcon,
  ReceiptIcon,
  SearchIcon,
  Trash2Icon,
  XCircleIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/common/native-select";
import {
  clearVerifiedSlipImages,
  createFeePlanAndAssign,
  deleteFeeRecord,
  markFeePaid,
  rejectFeeSlip,
} from "@/features/fees/actions";
import { deptTheme } from "@/lib/dept-theme";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface AdminFeeRow {
  id: string;
  title: string;
  fee_type: "semester" | "examination";
  amount: number;
  due_date: string | null;
  status: "unpaid" | "pending" | "paid" | "rejected";
  slip_path: string | null;
  reject_reason: string | null;
  receipt_no: string | null;
  student: {
    id: string;
    roll_no: string;
    full_name: string;
    class: { section: string | null; department: { code: string; name: string }; batch: { name: string } };
  };
}

export function FeesPanel({
  fees,
  departments,
  batches,
}: {
  fees: AdminFeeRow[];
  departments: { id: string; code: string; name: string }[];
  batches: { id: string; name: string }[];
}) {
  const [state, assignAction, assigning] = useActionState(createFeePlanAndAssign, undefined);
  const [tab, setTab] = useState<"pending" | "dues" | "paid" | "all">("dues");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [section, setSection] = useState("");
  const [feeType, setFeeType] = useState<"" | "semester" | "examination">("");
  const [feeTitle, setFeeTitle] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [clearing, startClear] = useTransition();

  useEffect(() => {
    if (state?.error) toast.error(state.error);
    if (state?.ok) toast.success(state.ok);
  }, [state]);

  const feeTitles = useMemo(() => [...new Set(fees.map((f) => f.title))].sort(), [fees]);

  const scoped = useMemo(() => {
    const query = q.trim().toLowerCase();
    return fees.filter((f) => {
      if (dept && f.student.class.department.code !== dept) return false;
      if (section && f.student.class.section !== section) return false;
      if (feeType && f.fee_type !== feeType) return false;
      if (feeTitle && f.title !== feeTitle) return false;
      if (query) {
        const hay = `${f.student.roll_no} ${f.student.full_name} ${f.title} ${f.fee_type} ${f.student.class.department.code} ${f.student.class.department.name}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [fees, dept, section, feeType, feeTitle, q]);

  const stats = useMemo(() => {
    let remaining = 0;
    let collected = 0;
    let pendingCount = 0;
    let duesCount = 0;
    let paidCount = 0;
    const unpaidStudents = new Set<string>();
    for (const f of scoped) {
      if (f.status === "paid") {
        collected += f.amount;
        paidCount += 1;
      } else {
        remaining += f.amount;
        duesCount += 1;
        unpaidStudents.add(f.student.id);
        if (f.status === "pending") pendingCount += 1;
      }
    }
    return { remaining, collected, pendingCount, duesCount, paidCount, unpaidStudents: unpaidStudents.size };
  }, [scoped]);

  const filtered = useMemo(() => {
    return scoped.filter((f) => {
      if (tab === "pending" && f.status !== "pending") return false;
      if (tab === "dues" && f.status === "paid") return false;
      if (tab === "paid" && f.status !== "paid") return false;
      return true;
    });
  }, [scoped, tab]);

  async function onApprove(id: string) {
    setBusyId(id);
    const res = await markFeePaid(id);
    setBusyId(null);
    if (res.error) toast.error(res.error);
    else toast.success("Fee marked as Paid.");
  }

  async function onReject(id: string) {
    const reason = window.prompt("Reason for rejecting slip (shown to student):", "Image unclear or wrong amount");
    if (!reason) return;
    setBusyId(id);
    const res = await rejectFeeSlip(id, reason);
    setBusyId(null);
    if (res.error) toast.error(res.error);
    else toast.success("Slip rejected.");
  }

  async function onDelete(id: string) {
    if (!window.confirm("Delete this fee record?")) return;
    setBusyId(id);
    const res = await deleteFeeRecord(id);
    setBusyId(null);
    if (res.error) toast.error(res.error);
    else toast.success("Fee record deleted.");
  }

  function onClearSlips() {
    if (!window.confirm("Delete stored slip images for already-paid fees to free Supabase storage? Receipt numbers will remain saved.")) return;
    startClear(async () => {
      const res = await clearVerifiedSlipImages();
      if (res.error) toast.error(res.error);
      else toast.success(`Cleared ${res.cleared ?? 0} verified slip image${res.cleared === 1 ? "" : "s"}.`);
    });
  }

  const deptCards = useMemo(() => {
    return departments.map((d) => {
      let remaining = 0;
      let pending = 0;
      const unpaidStudents = new Set<string>();
      for (const f of fees) {
        if (f.student.class.department.code !== d.code) continue;
        if (feeType && f.fee_type !== feeType) continue;
        if (feeTitle && f.title !== feeTitle) continue;
        if (f.status !== "paid") {
          remaining += f.amount;
          unpaidStudents.add(f.student.id);
          if (f.status === "pending") pending += 1;
        }
      }
      return { ...d, remaining, pending, unpaidCount: unpaidStudents.size };
    });
  }, [departments, fees, feeType, feeTitle]);

  const showDepartmentCards = !dept && !q.trim() && tab !== "pending";

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface rounded-2xl p-4">
          <div className="text-xs font-medium text-muted-foreground">Remaining Dues</div>
          <div className="mt-1 text-2xl font-bold text-rose-600">Rs. {stats.remaining.toLocaleString()}</div>
        </div>
        <div className="surface rounded-2xl p-4">
          <div className="text-xs font-medium text-muted-foreground">Collected</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">Rs. {stats.collected.toLocaleString()}</div>
        </div>
        <div className="surface rounded-2xl p-4">
          <div className="text-xs font-medium text-muted-foreground">Slips Pending Verification</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">{stats.pendingCount}</div>
        </div>
        <div className="surface rounded-2xl p-4">
          <div className="text-xs font-medium text-muted-foreground">Students with Dues</div>
          <div className="mt-1 text-2xl font-bold">{stats.unpaidStudents}</div>
        </div>
      </div>

      {/* Assign Fee */}
      <form action={assignAction} className="surface rounded-2xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Assign Semester or Examination Fee</h2>
            <p className="text-sm text-muted-foreground">Creates a fee entry for all active students in the selected scope.</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onClearSlips} disabled={clearing}>
            {clearing ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
            Free Storage (Clear Paid Slips)
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 sm:items-end">
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="fee-title">Title</Label>
            <Input id="fee-title" name="title" placeholder="e.g. Fall 2026 Semester Fee" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fee-type">Type</Label>
            <NativeSelect id="fee-type" name="fee_type" defaultValue="semester">
              <option value="semester">Semester Fee</option>
              <option value="examination">Examination Fee</option>
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fee-amount">Amount (Rs.)</Label>
            <Input id="fee-amount" name="amount" type="number" min={1} placeholder="25000" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fee-due">Due Date</Label>
            <Input id="fee-due" name="due_date" type="date" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fee-dept">Department</Label>
            <NativeSelect id="fee-dept" name="department_id" defaultValue="">
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.code} · {d.name}</option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fee-batch">Batch</Label>
            <NativeSelect id="fee-batch" name="batch_id" defaultValue="">
              <option value="">All batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </NativeSelect>
          </div>
          <Button type="submit" disabled={assigning} className="h-10 lg:col-span-1">
            {assigning ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
            Assign Fee
          </Button>
        </div>
      </form>

      {/* Filters & Table */}
      <div className="surface rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {dept && (
              <button
                type="button"
                onClick={() => {
                  setDept("");
                  setSection("");
                }}
                className="inline-flex items-center gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                <ArrowLeftIcon className="size-3.5" /> All Departments
              </button>
            )}
            {(
              [
                ["dues", `Remaining Dues (${stats.duesCount})`],
                ["pending", `Pending Slips (${stats.pendingCount})`],
                ["paid", `Paid (${stats.paidCount})`],
                ["all", `All (${scoped.length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={cn(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors",
                  tab === k ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect value={feeType} onChange={(e) => setFeeType(e.target.value as "" | "semester" | "examination")} className="h-9 w-36 text-xs">
              <option value="">All fee types</option>
              <option value="semester">Semester Fee</option>
              <option value="examination">Examination Fee</option>
            </NativeSelect>
            <NativeSelect value={feeTitle} onChange={(e) => setFeeTitle(e.target.value)} className="h-9 w-44 text-xs">
              <option value="">All fee titles</option>
              {feeTitles.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </NativeSelect>
            <NativeSelect value={dept} onChange={(e) => setDept(e.target.value)} className="h-9 w-40 text-xs">
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.code}>{d.code} · {d.name}</option>
              ))}
            </NativeSelect>
            <NativeSelect value={section} onChange={(e) => setSection(e.target.value)} className="h-9 w-32 text-xs">
              <option value="">All sections</option>
              <option value="A">Section A</option>
              <option value="B">Section B</option>
            </NativeSelect>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search roll, name, fee…" className="h-9 w-48 pl-8 text-xs" />
            </div>
          </div>
        </div>

        {showDepartmentCards ? (
          <div className="p-4">
            <p className="mb-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Select a Department to View Students & Fees
            </p>
            <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {deptCards.map((d) => {
                const t = deptTheme(d.code);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDept(d.code)}
                    className={cn("surface lift pressable group relative flex flex-col rounded-3xl p-4 text-left", t.ring)}
                  >
                    <div className="flex w-full items-start justify-between">
                      <div className={cn("flex size-11 items-center justify-center rounded-2xl font-mono text-xs font-bold text-white shadow-md shadow-black/10", t.solid)}>
                        {d.code}
                      </div>
                      <span className="flex size-7 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors group-hover:bg-foreground group-hover:text-background">
                        <ArrowUpRightIcon className="size-3.5" />
                      </span>
                    </div>
                    <div className="mt-3 font-semibold leading-snug">{d.name}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {d.unpaidCount} student{d.unpaidCount === 1 ? "" : "s"} with dues
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                        Rs. {d.remaining.toLocaleString()} due
                      </span>
                      {d.pending > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {d.pending} pending slip{d.pending === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
        <div className="divide-y">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No matching fee records.</div>
          ) : (
            filtered.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold">{f.student.roll_no}</span>
                    <span className="font-medium">{f.student.full_name}</span>
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                      {f.student.class.department.code}
                      {f.student.class.section ? `-${f.student.class.section}` : ""}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {f.title} ({f.fee_type}) · <b className="text-foreground">Rs. {f.amount.toLocaleString()}</b>
                    {f.due_date ? ` · Due ${fmtDate(f.due_date)}` : ""}
                    {f.receipt_no ? ` · Receipt ${f.receipt_no}` : ""}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase",
                      f.status === "paid"
                        ? "bg-emerald-100 text-emerald-800"
                        : f.status === "pending"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-rose-100 text-rose-800",
                    )}
                  >
                    {f.status}
                  </span>
                  {f.slip_path && (
                    <a
                      href={`/api/fees/slip/${f.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium hover:bg-muted"
                    >
                      <ReceiptIcon className="size-3.5" /> Slip
                    </a>
                  )}
                  {f.status !== "paid" && (
                    <>
                      <Button size="sm" variant="outline" className="h-8 text-xs text-emerald-700" disabled={busyId === f.id} onClick={() => onApprove(f.id)}>
                        <CheckCircle2Icon className="size-3.5" /> Mark Paid
                      </Button>
                      {f.status === "pending" && (
                        <Button size="sm" variant="outline" className="h-8 text-xs text-rose-700" disabled={busyId === f.id} onClick={() => onReject(f.id)}>
                          <XCircleIcon className="size-3.5" /> Reject
                        </Button>
                      )}
                    </>
                  )}
                  <Button size="sm" variant="ghost" className="h-8 px-2 text-muted-foreground hover:text-destructive" disabled={busyId === f.id} onClick={() => onDelete(f.id)}>
                    <Trash2Icon className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
        )}
      </div>
    </div>
  );
}
