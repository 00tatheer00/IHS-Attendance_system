"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, CopyIcon, Loader2Icon, RotateCcwIcon, Trash2Icon, UserXIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { clearFormData } from "@/features/student-info/actions";
import { deleteStudent } from "@/features/students/actions";

export function CopyListButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="outline"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        toast.success("Copied");
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />} {label}
    </Button>
  );
}

/**
 * Staff: either wipe the student's form details so they fill it in again,
 * or delete the student completely (e.g. a record made with a wrong roll number).
 */
export function RemoveStudentButton({ studentId, name, roll, submitted }: { studentId: string; name: string; roll: string; submitted: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"clear" | "delete" | null>(null);

  const run = (kind: "clear" | "delete") => {
    setBusy(kind);
    start(async () => {
      const r = kind === "clear" ? await clearFormData(studentId) : await deleteStudent(studentId);
      setBusy(null);
      if (r.error) return void toast.error(r.error);
      toast.success(kind === "clear" ? `${name} can fill in the form again` : `${name} deleted`);
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="sm" className="text-xs text-destructive hover:text-destructive" title={`Remove ${name}`} />}>
        <UserXIcon /> Remove
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {name} <span className="font-mono text-sm font-normal text-muted-foreground">{roll}</span>
          </DialogTitle>
          <DialogDescription>What do you want to do?</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {submitted && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run("clear")}
              className="pressable flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left hover:bg-muted disabled:opacity-60"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                {busy === "clear" ? <Loader2Icon className="size-4 animate-spin" /> : <RotateCcwIcon className="size-4" />}
              </span>
              <span>
                <span className="block text-sm font-semibold">Let them fill in the form again</span>
                <span className="block text-xs text-muted-foreground">Clears the email, CNIC and mobile they typed. The student stays on the class list with their attendance.</span>
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (confirm(`Delete ${name} (${roll}) completely? This cannot be undone.`)) run("delete");
            }}
            className="pressable flex w-full items-start gap-3 rounded-2xl border border-destructive/30 p-3.5 text-left hover:bg-destructive/5 disabled:opacity-60"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              {busy === "delete" ? <Loader2Icon className="size-4 animate-spin" /> : <Trash2Icon className="size-4" />}
            </span>
            <span>
              <span className="block text-sm font-semibold text-destructive">Delete the student completely</span>
              <span className="block text-xs text-muted-foreground">
                Removes them and everything they typed. They can then fill in the form again from the start with the same roll number.
              </span>
            </span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
