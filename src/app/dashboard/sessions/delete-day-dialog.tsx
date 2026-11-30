"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarXIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/common/native-select";
import { deleteDayAttendance, previewDayAttendance, type DaySession } from "@/features/sessions/actions";

/** Admin only: delete every class (and its attendance) held for one department on one date. */
export function DeleteDayDialog({ departments, today }: { departments: { id: string; code: string; name: string }[]; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dept, setDept] = useState("");
  const [date, setDate] = useState(today);
  const [preview, setPreview] = useState<{ key: string; sessions?: DaySession[]; error?: string } | null>(null);
  const [loading, startLoad] = useTransition();
  const [deleting, startDelete] = useTransition();

  const key = `${dept}|${date}`;
  useEffect(() => {
    if (!open || !dept || !date) return;
    startLoad(async () => {
      const r = await previewDayAttendance({ department_id: dept, date });
      setPreview({ key, ...r });
    });
  }, [open, dept, date, key]);

  const current = preview?.key === key ? preview : null;
  const sessions = current?.sessions ?? [];
  const marked = sessions.reduce((n, s) => n + s.marked, 0);
  const deptName = departments.find((d) => d.id === dept)?.name;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setPreview(null);
      }}
    >
      <DialogTrigger render={<Button variant="outline" className="text-destructive hover:text-destructive" />}>
        <CalendarXIcon /> Delete a day
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete a day’s attendance</DialogTitle>
          <DialogDescription>
            Taken attendance on the wrong day? This permanently deletes every class held for the department on that date, with all its attendance. It
            can’t be undone.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="del-dept">Department</Label>
            <NativeSelect id="del-dept" className="[&_select]:h-11" value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="">Choose…</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="del-date">Date</Label>
            <Input id="del-date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} className="h-11" />
          </div>
        </div>

        {dept && date && (
          <div className="rounded-2xl border p-3 text-sm">
            {loading || !current ? (
              <span className="flex items-center gap-2 text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" /> Checking…
              </span>
            ) : current.error ? (
              <span className="text-destructive">{current.error}</span>
            ) : sessions.length === 0 ? (
              <span className="text-muted-foreground">No attendance was taken for {deptName} on this date.</span>
            ) : (
              <>
                <p className="mb-2 font-medium">
                  {sessions.length} class{sessions.length === 1 ? "" : "es"} · {marked} attendance record{marked === 1 ? "" : "s"} will be deleted:
                </p>
                <ul className="space-y-1">
                  {sessions.map((s) => (
                    <li key={s.id} className="flex justify-between gap-3 text-muted-foreground">
                      <span className="font-mono text-xs text-foreground">{s.course}</span>
                      <span className="text-xs">
                        {s.marked} marked{s.status === "open" ? " · in progress" : s.status === "cancelled" ? " · cancelled" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <DialogFooter>
          <Button
            variant="destructive"
            disabled={deleting || loading || !sessions.length}
            onClick={() =>
              startDelete(async () => {
                const r = await deleteDayAttendance({ department_id: dept, date });
                if (r.error) return void toast.error(r.error);
                toast.success(`Deleted ${r.deleted} class${r.deleted === 1 ? "" : "es"}`, { description: `${deptName} · ${date}` });
                setOpen(false);
                setPreview(null);
                router.refresh();
              })
            }
          >
            {deleting ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
            Delete permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
