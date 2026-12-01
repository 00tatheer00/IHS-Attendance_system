"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, MailWarningIcon, SendIcon, UserIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/common/native-select";
import { sendEmailsNow } from "@/features/email/actions";

interface Dept {
  code: string;
  name: string;
  sections: string[];
}

export function SendEmailsPanel({ ready, departments, lowCount, total }: { ready: boolean; departments: Dept[]; lowCount: number; total: number }) {
  const router = useRouter();
  const [dept, setDept] = useState("");
  const [section, setSection] = useState("");
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"report" | "warning" | "one" | null>(null);
  const [roll, setRoll] = useState("");

  const sendOne = () => {
    if (!roll.trim()) return;
    setBusy("one");
    start(async () => {
      const r = await sendEmailsNow({ kind: "report", roll });
      setBusy(null);
      if (r.error) return void toast.error(r.error);
      if (r.failed) return void toast.error(`Not sent: ${r.errors[0] ?? "unknown error"}`, { duration: 10000 });
      toast.success(`Report emailed to ${roll.toUpperCase()}`, { description: "Check the inbox (and the Spam folder)." });
      router.refresh();
    });
  };
  const sections = departments.find((d) => d.code === dept)?.sections ?? [];
  const scope = dept ? `${departments.find((d) => d.code === dept)?.name}${section ? ` Section ${section}` : ""}` : "all departments";

  const send = (kind: "report" | "warning") => {
    const what = kind === "warning" ? `low-attendance warnings (below 75%) to ${scope}` : `attendance reports to every student in ${scope}`;
    if (!confirm(`Send ${what}?`)) return;
    setBusy(kind);
    start(async () => {
      const r = await sendEmailsNow({ kind, dept: dept || undefined, section: section || undefined });
      setBusy(null);
      if (r.error) return void toast.error(r.error);
      const parts = [`${r.sent} sent`];
      if (r.skipped) parts.push(`${r.skipped} already emailed today`);
      if (r.waiting) parts.push(`${r.waiting} waiting for tomorrow (daily limit)`);
      if (r.failed) parts.push(`${r.failed} failed`);
      (r.failed ? toast.warning : toast.success)(parts.join(" · "), { description: r.errors[0], duration: 10000 });
      router.refresh();
    });
  };

  return (
    <section className="surface rounded-2xl p-4 sm:p-5">
      <h2 className="text-sm font-semibold">Send now</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Each student gets their own report. A student is emailed at most once a day per kind; anything over the daily limit is held for the next day.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="em-dept">Department</Label>
          <NativeSelect
            id="em-dept"
            value={dept}
            className="[&_select]:h-11"
            onChange={(e) => {
              setDept(e.target.value);
              setSection("");
            }}
          >
            <option value="">All departments ({total})</option>
            {departments.map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="em-sec">Section</Label>
          <NativeSelect id="em-sec" value={section} disabled={!sections.length} className="[&_select]:h-11" onChange={(e) => setSection(e.target.value)}>
            <option value="">{sections.length ? "Both sections" : "—"}</option>
            {sections.map((s) => (
              <option key={s} value={s}>
                Section {s}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Button className="h-12 rounded-xl" disabled={!ready || pending} onClick={() => send("report")}>
          {busy === "report" ? <Loader2Icon className="animate-spin" /> : <SendIcon />} Send attendance reports
        </Button>
        <Button variant="outline" className="h-12 rounded-xl border-destructive/40 text-destructive hover:text-destructive" disabled={!ready || pending || !lowCount} onClick={() => send("warning")}>
          {busy === "warning" ? <Loader2Icon className="animate-spin" /> : <MailWarningIcon />} Send warnings (below 75%)
        </Button>
      </div>
      {pending && <p className="mt-3 text-xs text-muted-foreground">Sending… this can take up to a minute. Keep this page open.</p>}

      <div className="mt-5 border-t pt-4">
        <Label htmlFor="em-roll">Send to one student (test or resend)</Label>
        <div className="mt-1.5 flex gap-2">
          <Input
            id="em-roll"
            value={roll}
            onChange={(e) => setRoll(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === "Enter" && sendOne()}
            placeholder="CAR-F26-201"
            className="h-11 font-mono uppercase"
          />
          <Button variant="outline" className="h-11 shrink-0 rounded-xl" disabled={!ready || pending || !roll.trim()} onClick={sendOne}>
            {busy === "one" ? <Loader2Icon className="animate-spin" /> : <UserIcon />} Send
          </Button>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">Only this student gets their report — nobody else is emailed.</p>
      </div>
    </section>
  );
}
