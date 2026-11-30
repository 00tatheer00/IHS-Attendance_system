"use client";
import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2Icon, ClipboardCheckIcon, Loader2Icon, SendIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/common/native-select";
import { submitStudentInfo, type InfoFormState } from "@/features/student-info/actions";
import { normalizeRoll } from "@/features/student-info/roll";
import { sectionForRoll } from "@/config/institute";
import { deptTheme } from "@/lib/dept-theme";
import { cn } from "@/lib/utils";

interface Props {
  departments: { code: string; name: string; has_sections: boolean; is_locked: boolean }[];
  batches: { intake_code: string | null; name: string }[];
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label} <span className="text-destructive">*</span>
      </Label>
      {children}
      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function StudentInfoForm({ departments, batches }: Props) {
  const [state, action, pending] = useActionState<InfoFormState, FormData>(submitStudentInfo, undefined);
  const [roll, setRoll] = useState("");

  // Live preview of where the student will be placed
  const placement = useMemo(() => {
    const r = normalizeRoll(roll);
    if (!r) return null;
    const [code, intake] = r.split("-");
    const dept = departments.find((d) => d.code === code);
    const batch = batches.find((b) => b.intake_code === intake);
    if (!dept) return { roll: r, error: `“${code}” is not a department code` };
    if (dept.is_locked) return { roll: r, error: `${dept.name} is not taking this form yet` };
    if (!batch) return { roll: r, error: `Batch “${intake}” not found` };
    return { roll: r, code: dept.code, department: dept.name, section: dept.has_sections ? sectionForRoll(r) : null, batch: batch.name };
  }, [roll, departments, batches]);

  if (state?.ok) {
    const ok = state.ok;
    return (
      <div className="surface flex flex-col items-center rounded-3xl px-6 py-10 text-center">
        <CheckCircle2Icon className="size-14 text-success" />
        <h2 className="mt-4 text-xl font-bold tracking-tight">Thank you, {ok.name.split(" ")[0]}!</h2>
        <p className="mt-1 text-sm text-muted-foreground">Your details have been received.</p>
        <dl className="mt-6 grid w-full max-w-xs grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-left text-sm">
          <dt className="text-muted-foreground">Roll number</dt>
          <dd className="font-mono font-semibold">{ok.roll}</dd>
          <dt className="text-muted-foreground">Department</dt>
          <dd className="font-medium">
            BS {ok.department}
            {ok.section ? ` · Section ${ok.section}` : ""}
          </dd>
          <dt className="text-muted-foreground">Batch</dt>
          <dd className="font-medium">{ok.batch}</dd>
        </dl>
        <p className="mt-6 text-xs text-muted-foreground">Your attendance reports will be sent to your email. If anything is wrong, tell your teacher.</p>
        <Button
          size="lg"
          className="mt-6 h-11 rounded-full px-5"
          render={<Link href={`/status?dept=${ok.roll.split("-")[0]}${ok.section ? `&section=${ok.section}` : ""}&q=${ok.roll}`} />}
          nativeButton={false}
        >
          <ClipboardCheckIcon /> Check your data
        </Button>
      </div>
    );
  }

  const err = (f: string) => (state?.field === f ? state.error : undefined);
  const val = (f: string) => state?.values?.[f] ?? "";

  return (
    <form key={JSON.stringify(state?.values ?? {})} action={action} className="surface space-y-5 rounded-3xl p-5 sm:p-6" noValidate>
      <Field id="roll_no" label="Roll number" hint="Your complete roll number, e.g. CAR-F26-01" error={err("roll_no")}>
        <Input
          id="roll_no"
          name="roll_no"
          value={roll}
          onChange={(e) => setRoll(e.target.value.toUpperCase())}
          placeholder="CAR-F26-01"
          autoComplete="off"
          autoCapitalize="characters"
          className="h-11 font-mono tracking-wide uppercase"
          required
        />
        {placement &&
          (placement.error ? (
            <p className="flex items-center gap-1.5 text-xs font-medium text-destructive">
              <TriangleAlertIcon className="size-3.5" /> {placement.error}
            </p>
          ) : (
            <div className={cn("flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium", deptTheme(placement.code!).soft)}>
              <CheckCircle2Icon className="size-4 shrink-0" />
              BS {placement.department}
              {placement.section ? ` · Section ${placement.section}` : ""} · {placement.batch}
            </div>
          ))}
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="full_name" label="Full name" error={err("full_name")}>
          <Input id="full_name" name="full_name" defaultValue={val("full_name")} autoComplete="name" className="h-11" required />
        </Field>
        <Field id="father_name" label="Father’s name" error={err("father_name")}>
          <Input id="father_name" name="father_name" defaultValue={val("father_name")} autoComplete="off" className="h-11" required />
        </Field>
        <Field id="gender" label="Gender" error={err("gender")}>
          <NativeSelect id="gender" name="gender" defaultValue={val("gender")} className="[&_select]:h-11" required>
            <option value="" disabled>
              Choose…
            </option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </NativeSelect>
        </Field>
        <Field id="cnic" label="CNIC / B-Form number" hint="13 digits" error={err("cnic")}>
          <Input id="cnic" name="cnic" defaultValue={val("cnic")} inputMode="numeric" placeholder="17301-1234567-1" autoComplete="off" className="h-11 font-mono" required />
        </Field>
        <Field id="phone" label="Mobile number" error={err("phone")}>
          <Input id="phone" name="phone" defaultValue={val("phone")} type="tel" inputMode="tel" placeholder="0300-1234567" autoComplete="tel" className="h-11 font-mono" required />
        </Field>
      </div>

      <div className="space-y-5 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-900 dark:bg-indigo-950/30">
        <p className="text-sm font-medium">Your attendance reports will be sent to this email. Please type it carefully.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="email" label="Email" error={err("email")}>
            <Input id="email" name="email" defaultValue={val("email")} type="email" inputMode="email" autoComplete="email" placeholder="name@gmail.com" className="h-11" required />
          </Field>
          <Field id="email_confirm" label="Confirm email" error={err("email_confirm")}>
            <Input id="email_confirm" name="email_confirm" defaultValue={val("email_confirm")} type="email" inputMode="email" autoComplete="off" className="h-11" onPaste={(e) => e.preventDefault()} required />
          </Field>
        </div>
      </div>

      {state?.error && !state.field && (
        <p className="flex items-center gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          <TriangleAlertIcon className="size-4 shrink-0" /> {state.error}
        </p>
      )}

      <Button type="submit" size="lg" className="h-12 w-full rounded-2xl text-base" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
        Submit
      </Button>
      <p className="text-center text-xs text-muted-foreground">You can submit this form only once. Check your details before submitting.</p>
    </form>
  );
}
