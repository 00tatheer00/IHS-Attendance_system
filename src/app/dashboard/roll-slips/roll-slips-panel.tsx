"use client";
import { useActionState, useEffect, useMemo, useState } from "react";
import { CalendarPlusIcon, CheckCircle2Icon, FileDownIcon, Loader2Icon, PlusIcon, ShieldAlertIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/common/native-select";
import { addExamScheduleItem, createExamSchedule, deleteExamSchedule, deleteExamScheduleItem } from "@/features/fees/actions";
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
  const [schedState, schedAction, creating] = useActionState(createExamSchedule, undefined);
  const [itemState, itemAction, addingItem] = useActionState(addExamScheduleItem, undefined);
  const [deptId, setDeptId] = useState(departments[0]?.id ?? "");
  const [batchId, setBatchId] = useState(batches[0]?.id ?? "");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (schedState?.error) toast.error(schedState.error);
    if (schedState?.ok) toast.success(schedState.ok);
  }, [schedState]);

  useEffect(() => {
    if (itemState?.error) toast.error(itemState.error);
  }, [itemState]);

  const classStudents = useMemo(
    () => students.filter((s) => (!deptId || s.department_id === deptId) && (!batchId || s.batch_id === batchId)),
    [students, deptId, batchId],
  );
  const eligibleCount = classStudents.filter((s) => s.eligible).length;

  return (
    <div className="space-y-6">
      {/* Bulk Print Eligibility */}
      <div className="surface rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Print Roll No Slips (Eligible Students)</h2>
            <p className="text-sm text-muted-foreground">
              Only students with all fees <b>Paid</b> and attendance <b>≥ {MIN_ATTENDANCE_PCT}%</b> are included.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect value={deptId} onChange={(e) => setDeptId(e.target.value)} className="h-9 w-40 text-xs">
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.code} · {d.name}</option>
              ))}
            </NativeSelect>
            <NativeSelect value={batchId} onChange={(e) => setBatchId(e.target.value)} className="h-9 w-36 text-xs">
              <option value="">All batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </NativeSelect>
            <a
              href={`/api/roll-slips/pdf?dept=${encodeURIComponent(deptId)}&batch=${encodeURIComponent(batchId)}`}
              target="_blank"
              rel="noreferrer"
              className={cn(
                "pressable inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground",
                eligibleCount === 0 && "pointer-events-none opacity-50",
              )}
            >
              <FileDownIcon className="size-4" /> Print Eligible PDF ({eligibleCount})
            </a>
          </div>
        </div>

        <div className="mt-4 max-h-80 divide-y overflow-y-auto rounded-2xl border">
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
                <div className="flex items-center gap-2 text-xs">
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
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Create Exam Schedule */}
      <form action={schedAction} className="surface rounded-2xl p-5">
        <h2 className="font-semibold">Create Exam Datesheet</h2>
        <p className="mb-4 text-sm text-muted-foreground">Subjects, dates, timings and rooms shown on the Roll No Slip.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5 lg:col-span-2">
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
          <div className="space-y-1.5">
            <Label htmlFor="sched-batch">Batch</Label>
            <NativeSelect id="sched-batch" name="batch_id" required>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5 lg:col-span-4">
            <Label htmlFor="sched-inst">Instructions (optional)</Label>
            <Textarea id="sched-inst" name="instructions" rows={2} placeholder="Leave blank to use default exam instructions." />
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={creating} className="w-full">
              {creating ? <Loader2Icon className="animate-spin" /> : <CalendarPlusIcon />}
              Create Schedule
            </Button>
          </div>
        </div>
      </form>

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
