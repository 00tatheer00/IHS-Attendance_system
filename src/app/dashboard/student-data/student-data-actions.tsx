"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, CopyIcon, Loader2Icon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { allowResubmit } from "@/features/student-info/actions";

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

/** Lets a student fill in the form again (their current details stay until they resubmit). */
export function AllowResubmitButton({ studentId, name }: { studentId: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      className="text-xs text-muted-foreground"
      disabled={pending}
      title="Let this student fill in the form again"
      onClick={() => {
        if (!confirm(`Let ${name} fill in the form again? Their new details will replace the current ones.`)) return;
        start(async () => {
          const r = await allowResubmit(studentId);
          if (r.error) return void toast.error(r.error);
          toast.success(`${name} can submit the form again`);
          router.refresh();
        });
      }}
    >
      {pending ? <Loader2Icon className="animate-spin" /> : <RotateCcwIcon />} Allow again
    </Button>
  );
}
