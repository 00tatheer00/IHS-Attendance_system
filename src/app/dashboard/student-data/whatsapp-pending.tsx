"use client";
import { useState } from "react";
import { CheckIcon, CopyIcon, MessageCircleIcon, SendIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { STUDENT_FORM_DEADLINE } from "@/config/institute";

export interface PendingGroup {
  /** e.g. "BS Emergency" or "BS Cardiology — Section A" */
  title: string;
  students: { roll: string; name: string }[];
}

function deadlineText() {
  if (!STUDENT_FORM_DEADLINE) return null;
  const d = new Date(STUDENT_FORM_DEADLINE);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", hour12: true }).format(d);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(d);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", weekday: "long", day: "numeric", month: "long" }).format(d);
  return day === today ? `aaj ${time}` : `${date}, ${time}`;
}

function buildMessage(groups: PendingGroup[], heading: string, link: string) {
  const lines: string[] = [`📢 *Form abhi tak fill nahi hua* — ${heading}`, "", "In students ne abhi tak apna data fill nahi kiya:"];
  for (const g of groups) {
    if (groups.length > 1) lines.push("", `*${g.title}*`);
    else lines.push("");
    g.students.forEach((s, i) => lines.push(`${i + 1}. ${s.roll}  ${s.name}`));
  }
  lines.push("", `👉 Foran fill karein: ${link}`);
  const dl = deadlineText();
  if (dl) lines.push(`⏰ Aakhri waqt: *${dl}*`);
  lines.push("⚠️ *Jo student form fill nahi karega, us ki attendance nahi lagegi.*");
  return lines.join("\n");
}

/** Ready-to-send WhatsApp message listing the students who haven't filled in the form. */
export function WhatsAppPendingButton({ groups, heading, label, size }: { groups: PendingGroup[]; heading: string; label?: string; size?: "sm" }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const total = groups.reduce((n, g) => n + g.students.length, 0);
  const text = open ? buildMessage(groups, heading, `${window.location.origin}/form`) : "";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size={size} className="bg-[#25D366] text-white hover:bg-[#1ebe5b]" />}>
        <MessageCircleIcon /> {label ?? "WhatsApp: pending"} ({total})
      </DialogTrigger>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Pending students — WhatsApp message</DialogTitle>
          <DialogDescription>
            {total} student{total === 1 ? "" : "s"} haven’t filled in the form. Copy this message or open it in WhatsApp.
          </DialogDescription>
        </DialogHeader>
        <pre className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-[#e7ffdb] p-4 font-sans text-[13px] leading-relaxed whitespace-pre-wrap text-[#111b21] dark:bg-emerald-950 dark:text-emerald-50">
          {text}
        </pre>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(text);
              setCopied(true);
              toast.success("Message copied — paste it in your WhatsApp group");
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <CheckIcon /> : <CopyIcon />} Copy message
          </Button>
          <Button
            nativeButton={false}
            className="bg-[#25D366] text-white hover:bg-[#1ebe5b]"
            render={<a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" />}
          >
            <SendIcon /> Open WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
