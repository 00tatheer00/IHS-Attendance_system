"use client";
import { useActionState, useEffect, useState } from "react";
import { ClipboardCheckIcon, Loader2Icon, ScanLineIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/common/native-select";
import { startSession } from "@/features/sessions/actions";
import { todayPK } from "@/lib/format";
import { readLocal, useBrowserValue } from "@/lib/use-browser";

const LAST_KEY = "ihs:last-course";

export function StartSessionForm({ offerings, defaultId }: { offerings: { id: string; label: string }[]; defaultId?: string }) {
  const [state, action, pending] = useActionState(startSession, undefined);
  // Remember the last course used on this device (teachers usually repeat).
  const last = useBrowserValue(() => readLocal(LAST_KEY), null);
  const remembered = last && offerings.some((o) => o.id === last) ? last : null;
  const [picked, setCourse] = useState<string | null>(null);
  const course = picked ?? defaultId ?? remembered ?? offerings[0]?.id ?? "";
  const today = todayPK();

  useEffect(() => {
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form
      action={action}
      onSubmit={() => {
        try { localStorage.setItem(LAST_KEY, course); } catch {}
      }}
      className="surface rounded-3xl p-5"
    >
      <div className="flex items-center gap-3">
        <div className="bg-hero flex size-11 items-center justify-center rounded-2xl text-white shadow-lg shadow-indigo-900/25">
          <ScanLineIcon className="size-5" />
        </div>
        <div>
          <h2 className="font-medium">Start a class</h2>
          <p className="text-sm text-muted-foreground">Scan ID cards live, or pick an earlier date to enter paper attendance.</p>
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_170px_1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="offering_id">Course</Label>
          <NativeSelect id="offering_id" name="offering_id" value={course} onChange={(e) => setCourse(e.target.value)}>
            {offerings.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session_date">Date</Label>
          <Input id="session_date" name="session_date" type="date" defaultValue={today} max={today} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="topic">
            Topic <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input id="topic" name="topic" placeholder="e.g. Introduction to MS Excel" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="after" value="roster" variant="outline" className="h-11 px-4" disabled={pending || !course}>
            <ClipboardCheckIcon />
            Mark P / A
          </Button>
          <Button type="submit" name="after" value="scan" className="h-11 px-5" disabled={pending || !course}>
            {pending ? <Loader2Icon className="animate-spin" /> : <ScanLineIcon />}
            Start scanning
          </Button>
        </div>
      </div>
    </form>
  );
}
