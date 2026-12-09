"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CopyPlusIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { duplicateSession } from "@/features/sessions/actions";

const pkTime = (iso: string, addMinutes = 0) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(Date.parse(iso) + addMinutes * 60_000));

/** Double period: copy a finished class (and its attendance) to another date/time. */
export function DuplicateDialog({
  open,
  onOpenChange,
  sessionId,
  sessionDate,
  startedAt,
  marked,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  sessionId: string;
  sessionDate: string;
  startedAt: string;
  marked: number;
}) {
  const router = useRouter();
  const [date, setDate] = useState(sessionDate);
  const [time, setTime] = useState(() => pkTime(startedAt, 60));
  const [pending, start] = useTransition();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Duplicate class (double period)</DialogTitle>
          <DialogDescription>
            Took two periods with the same students? This adds a second class at the time below with the same attendance ({marked} student
            {marked === 1 ? "" : "s"}), so it counts as two classes. You can still correct anyone in the new class.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="dup-date">Date</Label>
            <Input id="dup-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dup-time">Start time</Label>
            <Input id="dup-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-11" />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          This class started at <span className="font-medium text-foreground">{pkTime(startedAt)}</span>. The copy usually starts an hour later.
        </p>
        <DialogFooter>
          <Button
            disabled={pending || !date || !time}
            onClick={() =>
              start(async () => {
                const r = await duplicateSession(sessionId, { date, time });
                if (r.error) return void toast.error(r.error);
                toast.success("Second class added", { description: `Same attendance, starting ${time}.` });
                onOpenChange(false);
                router.push(`/dashboard/sessions/${r.id}`);
              })
            }
            className="h-11"
          >
            {pending ? <Loader2Icon className="animate-spin" /> : <CopyPlusIcon />} Add second class
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
