"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRoundIcon, Loader2Icon, UserIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/common/native-select";
import { sendLoginsNow } from "@/features/email/actions";

interface Dept {
  code: string;
  name: string;
  sections: string[];
}

/** Admin: email students their login (email + random password). */
export function LoginsPanel({ ready, departments, withLogin, total }: { ready: boolean; departments: Dept[]; withLogin: number; total: number }) {
  const router = useRouter();
  const [dept, setDept] = useState("");
  const [section, setSection] = useState("");
  const [roll, setRoll] = useState("");
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"all" | "one" | null>(null);
  const sections = departments.find((d) => d.code === dept)?.sections ?? [];
  const scope = dept ? `${departments.find((d) => d.code === dept)?.name}${section ? ` Section ${section}` : ""}` : "all departments";

  const run = (kind: "all" | "one") => {
    if (kind === "all" && !confirm(`Email login details to every student in ${scope} who hasn’t received them yet?`)) return;
    setBusy(kind);
    start(async () => {
      const r = kind === "one" ? await sendLoginsNow({ roll }) : await sendLoginsNow({ dept: dept || undefined, section: section || undefined });
      setBusy(null);
      if (r.error) return void toast.error(r.error);
      const parts = [`${r.sent} login${r.sent === 1 ? "" : "s"} emailed`];
      if (r.lastSent) parts.push(`up to ${r.lastSent.roll} (${r.lastSent.department})`);
      if (r.skipped) parts.push(`${r.skipped} already had theirs`);
      if (r.waiting) parts.push(`${r.waiting} queued for tomorrow (daily limit)`);
      if (r.failed) parts.push(`${r.failed} failed`);
      (r.failed ? toast.warning : toast.success)(parts.join(" · "), { description: r.errors[0], duration: 15000 });
      router.refresh();
    });
  };

  return (
    <section className="surface rounded-2xl p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <KeyRoundIcon className="size-4 text-primary" /> Student logins
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Each student signs in with their email and a random password we email them; they choose their own password on first sign-in. Any students beyond today’s daily limit are emailed automatically tomorrow. {withLogin} of {total} students with an email have a login.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <NativeSelect
          aria-label="Department"
          value={dept}
          className="[&_select]:h-11"
          onChange={(e) => {
            setDept(e.target.value);
            setSection("");
          }}
        >
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.code} value={d.code}>
              {d.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Section" value={section} disabled={!sections.length} className="[&_select]:h-11" onChange={(e) => setSection(e.target.value)}>
          <option value="">{sections.length ? "Both sections" : "—"}</option>
          {sections.map((s) => (
            <option key={s} value={s}>
              Section {s}
            </option>
          ))}
        </NativeSelect>
      </div>
      <Button className="mt-3 h-12 w-full rounded-xl" disabled={!ready || pending} onClick={() => run("all")}>
        {busy === "all" ? <Loader2Icon className="animate-spin" /> : <KeyRoundIcon />} Email login details
      </Button>

      <div className="mt-5 border-t pt-4">
        <Label htmlFor="login-roll">One student — new password (test or forgotten)</Label>
        <div className="mt-1.5 flex gap-2">
          <Input
            id="login-roll"
            value={roll}
            onChange={(e) => setRoll(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === "Enter" && roll.trim() && run("one")}
            placeholder="CAR-F26-201"
            className="h-11 font-mono uppercase"
          />
          <Button variant="outline" className="h-11 shrink-0 rounded-xl" disabled={!ready || pending || !roll.trim()} onClick={() => run("one")}>
            {busy === "one" ? <Loader2Icon className="animate-spin" /> : <UserIcon />} Send
          </Button>
        </div>
      </div>
      {pending && <p className="mt-3 text-xs text-muted-foreground">Sending… keep this page open.</p>}
    </section>
  );
}
