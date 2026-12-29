"use client";
import { useActionState, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CalendarPlusIcon,
  CheckCircle2Icon,
  FileDownIcon,
  FileSpreadsheetIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
  ShieldAlertIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/common/native-select";
import { addExamScheduleItem, createExamSchedule, deleteExamSchedule, deleteExamScheduleItem } from "@/features/fees/actions";
import { deptTheme } from "@/lib/dept-theme";
import { fmtDate } from "@/lib/format";
import { MIN_ATTENDANCE_PCT } from "@/config/institute";
import { cn } from "@/lib/utils";

export interface ScheduleRow {
  id: string;
  title: string;
  session_label: string | null;
  department_id: string;
  batch_id: string;
  section: string | null;
  department: { code: string; name: string };
  batch: { name: string };
  items: { id: string; exam_date: string; time_label: string; room: string | null; subject: { code: string; name: string } }[];
}

export interface EligibilityRow {
  id: string;
  roll_no: string;
  full_name: string;
  department_id: string;
  batch_id: string;
  dept_code: string;
  section: string | null;
  unpaidCount: number;
  attendancePct: number | null;
  eligible: boolean;
}

export function RollSlipsPanel({
  schedules,
  students,
  departments,
  batches,
  subjects,
}: {
  schedules: ScheduleRow[];
  students: EligibilityRow[];
  departments: { id: string; code: string; name: string }[];
  batches: { id: string; name: string }[];
  subjects: { id: string; code: string; name: string }[];
}) {
  const [schedOpen, setSchedOpen] = useState(false);
  const [schedState, schedAction, creating] = useActionState(
    async (prev: { error?: string; ok?: string } | undefined, fd: FormData) => {
      const res = await createExamSchedule(prev, fd);
      if (res?.ok) setSchedOpen(false);
      return res;
    },
    undefined,
  );
  const [itemState, itemAction, addingItem] = useActionState(addExamScheduleItem, undefined);
  const [deptId, setDeptId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [section, setSection] = useState("");
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (schedState?.error) toast.error(schedState.error);
    if (schedState?.ok) toast.success(schedState.ok);
  }, [schedState]);

  useEffect(() => {
    if (itemState?.error) toast.error(itemState.error);
  }, [itemState]);

  const deptCards = useMemo(() => {
    return departments.map((d) => {
      const list = students.filter((s) => s.department_id === d.id && (!batchId || s.batch_id === batchId));
      const eligible = list.filter((s) => s.eligible).length;
      return { ...d, total: list.length, eligible };
    });
  }, [departments, students, batchId]);

  const classStudents = useMemo(() => {
    const query = q.trim().toLowerCase();
    return students.filter((s) => {
      if (deptId && s.department_id !== deptId) return false;
      if (batchId && s.batch_id !== batchId) return false;
      if (section && s.section !== section) return false;
      if (query && !`${s.roll_no} ${s.full_name}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [students, deptId, batchId, section, q]);
  const eligibleCount = classStudents.filter((s) => s.eligible).length;
  const showDeptCards = !deptId && !q.trim();

  const selectedDeptCode = departments.find((d) => d.id === deptId)?.code ?? "";
  const exportUrl = `/api/fees/export?dept=${encodeURIComponent(selectedDeptCode)}&section=${encodeURIComponent(section)}&status=all&q=${encodeURIComponent(q)}`;

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <a
          href={exportUrl}
          className="pressable inline-flex h-9 items-center gap-1.5 rounded-xl border bg-background px-3.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
        >
          <FileSpreadsheetIcon className="size-4" /> Export Excel
        </a>
        <Button type="button" size="sm" className="h-9 rounded-xl text-xs" onClick={() => setSchedOpen(true)}>
          <CalendarPlusIcon className="size-4" /> New Datesheet
        </Button>
      </div>

      {/* Bulk Print Eligibility */}
      <div className="surface rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Roll No Slips & Eligibility</h2>
            <p className="text-sm text-muted-foreground">
              Students need cleared fees & <b>≥ {MIN_ATTENDANCE_PCT}%</b> attendance. Admin can download any student’s slip directly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {deptId && (
              <button
                type="button"
                onClick={() => {
                  setDeptId("");
                  setSection("");
                }}
                className="inline-flex h-9 items-center gap-1 rounded-xl border bg-background px-2.5 text-xs font-semibold hover:bg-muted"
              >
                <ArrowLeftIcon className="size-3.5" /> All Departments
              </button>
            )}
            <NativeSelect value={deptId} onChange={(e) => setDeptId(e.target.value)} className="h-9 w-40 text-xs">
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.code} · {d.name}</option>
              ))}
            </NativeSelect>
            <NativeSelect value={batchId} onChange={(e) => setBatchId(e.target.value)} className="h-9 w-32 text-xs">
              <option value="">All batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </NativeSelect>
            {deptId && (
              <NativeSelect value={section} onChange={(e) => setSection(e.target.value)} className="h-9 w-28 text-xs">
                <option value="">All sections</option>
                <option value="A">Section A</option>
                <option value="B">Section B</option>
              </NativeSelect>
            )}
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search roll or name…" className="h-9 w-44 pl-8 text-xs" />
            </div>
            <a
              href={`/api/roll-slips/pdf?dept=${encodeURIComponent(deptId)}&batch=${encodeURIComponent(batchId)}&section=${encodeURIComponent(section)}`}
              target="_blank"
              rel="noreferrer"
              className={cn(
                "pressable inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground",
                eligibleCount === 0 && "pointer-events-none opacity-50",
              )}
            >
              <FileDownIcon className="size-4" /> Print Eligible ({eligibleCount})
            </a>
          </div>
        </div>

        {showDeptCards ? (
          <div className="mt-4">
            <p className="mb-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Select a Department to Search & Download Slips
            </p>
            <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {deptCards.map((d) => {
                const t = deptTheme(d.code);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDeptId(d.id)}
                    className={cn("surface lift pressable group flex flex-col rounded-3xl p-4 text-left", t.ring)}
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
                      {d.eligible} of {d.total} eligible
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
        <div className="mt-4 max-h-96 divide-y overflow-y-auto rounded-2xl border">
          {classStudents.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">No active students in this filter.</div>
          ) : (
            classStudents.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold">{s.roll_no}</span>
                  <span className="font-medium">{s.full_name}</span>
                  <span className="text-xs text-muted-foreground">
                    ({s.dept_code}{s.section ? `-${s.section}` : ""})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span>Att: {s.attendancePct === null ? "—" : `${s.attendancePct}%`}</span>
                  {s.eligible ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                      <CheckCircle2Icon className="size-3" /> Eligible
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 font-semibold text-rose-800">
                      <ShieldAlertIcon className="size-3" />
                      {s.unpaidCount > 0 ? `${s.unpaidCount} Unpaid Fee` : `Att < ${MIN_ATTENDANCE_PCT}%`}
                    </span>
                  )}
                  <a
                    href={`/api/roll-slips/pdf?student=${s.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-7 items-center gap-1 rounded-lg border bg-background px-2.5 text-xs font-semibold hover:bg-muted"
                  >
                    <FileDownIcon className="size-3.5" /> Download Slip
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
        )}
      </div>

      {/* Create Exam Schedule Dialog */}
      <Dialog open={schedOpen} onOpenChange={setSchedOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Exam Datesheet</DialogTitle>
          </DialogHeader>
          <form action={schedAction} className="grid gap-3 pt-2 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sched-title">Exam Title</Label>
              <Input id="sched-title" name="title" placeholder="e.g. Semester 1 Final Examination" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sched-session">Session</Label>
              <Input id="sched-session" name="session_label" placeholder="Fall 2026" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sched-dept">Department</Label>
              <NativeSelect id="sched-dept" name="department_id" required>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.code} · {d.name}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sched-batch">Batch</Label>
              <NativeSelect id="sched-batch" name="batch_id" required>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sched-inst">Instructions (optional)</Label>
              <Textarea id="sched-inst" name="instructions" rows={2} placeholder="Leave blank to use default exam instructions." />
            </div>
            <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setSchedOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={creating}>
                {creating ? <Loader2Icon className="animate-spin" /> : <CalendarPlusIcon />}
                Create Schedule
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Existing Schedules */}
      <div className="space-y-4">
        {schedules.map((sch) => (
          <div key={sch.id} className="surface rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div>
                <h3 className="font-semibold">
                  {sch.title} {sch.session_label ? `(${sch.session_label})` : ""}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {sch.department.code} · {sch.department.name} · {sch.batch.name}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="text-muted-foreground hover:text-destructive"
                disabled={busyId === sch.id}
                onClick={async () => {
                  setBusyId(sch.id);
                  await deleteExamSchedule(sch.id);
                  setBusyId(null);
                }}
              >
                <Trash2Icon className="size-4" /> Delete
              </Button>
            </div>

            <div className="mt-3 divide-y rounded-xl border">
              {sch.items.length === 0 ? (
                <div className="p-3 text-xs text-muted-foreground">No subjects added to this datesheet yet.</div>
              ) : (
                sch.items
                  .slice()
                  .sort((a, b) => a.exam_date.localeCompare(b.exam_date))
                  .map((it) => (
                    <div key={it.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                      <div>
                        <span className="font-mono text-xs font-bold">{it.subject.code}</span> {it.subject.name}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span>{fmtDate(it.exam_date)} · {it.time_label}{it.room ? ` · ${it.room}` : ""}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            setBusyId(it.id);
                            await deleteExamScheduleItem(it.id);
                            setBusyId(null);
                          }}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2Icon className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>

            <form action={itemAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_150px_140px_120px_auto] sm:items-end">
              <input type="hidden" name="schedule_id" value={sch.id} />
              <div>
                <Label className="text-xs">Subject</Label>
                <NativeSelect name="subject_id" className="h-9 text-xs" required>
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>{sub.code} · {sub.name}</option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <Label className="text-xs">Date</Label>
                <Input name="exam_date" type="date" className="h-9 text-xs" required />
              </div>
              <div>
                <Label className="text-xs">Time</Label>
                <Input name="time_label" placeholder="9:00 AM - 12:00 PM" className="h-9 text-xs" required />
              </div>
              <div>
                <Label className="text-xs">Room / Hall</Label>
                <Input name="room" placeholder="Hall A" className="h-9 text-xs" />
              </div>
              <Button type="submit" size="sm" disabled={addingItem} className="h-9">
                <PlusIcon className="size-3.5" /> Add
              </Button>
            </form>
          </div>
        ))}
      </div>
    </div>
  );
}
