"use client";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlarmClockOffIcon, ArrowRightIcon, CheckCircle2Icon, IdCardIcon, Loader2Icon, MailIcon, SendIcon, TriangleAlertIcon, UserRoundIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitStudentInfo, type InfoFormState } from "@/features/student-info/actions";
import { normalizeRoll } from "@/features/student-info/roll";
import { sectionForRoll } from "@/config/institute";
import { deptTheme } from "@/lib/dept-theme";
import { cn } from "@/lib/utils";
import { useFormClosed } from "@/components/common/countdown";

interface Props {
  departments: { code: string; name: string; has_sections: boolean; is_locked: boolean }[];
  batches: { intake_code: string | null; name: string }[];
}

const REQUIRED = ["roll_no", "full_name", "father_name", "gender", "cnic", "phone", "email", "email_confirm"] as const;

/** 1730112345671 → 17301-1234567-1 while typing */
function formatCnic(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 13);
  return [d.slice(0, 5), d.slice(5, 12), d.slice(12)].filter(Boolean).join("-");
}
/** 03001234567 → 0300-1234567 while typing */
function formatPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length > 4 ? `${d.slice(0, 4)}-${d.slice(4)}` : d;
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", error && "anim-shake")}>
      <Label htmlFor={id} className="text-[13px]">
        {label} <span className="text-destructive">*</span>
      </Label>
      {children}
      {error ? (
        <p className="anim-fade-up flex items-center gap-1 text-xs font-medium text-destructive">
          <TriangleAlertIcon className="size-3.5 shrink-0" /> {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function Step({ n, title, icon, children, className }: { n: number; title: string; icon: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("surface rounded-3xl p-4 sm:p-6", className)}>
      <h2 className="mb-4 flex items-center gap-2.5 text-[15px] font-semibold">
        <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{n}</span>
        {title}
        <span className="ml-auto text-muted-foreground [&_svg]:size-4">{icon}</span>
      </h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function StudentInfoForm({ departments, batches }: Props) {
  const [state, action, pending] = useActionState<InfoFormState, FormData>(submitStudentInfo, undefined);
  const [roll, setRoll] = useState("");
  const [gender, setGender] = useState(state?.values?.gender ?? "");
  const [filled, setFilled] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const closed = useFormClosed();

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

  const countFilled = () => {
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    setFilled(REQUIRED.filter((k) => String(fd.get(k) ?? "").trim()).length);
  };

  // After an error: refill progress, then bring the wrong field into view
  useEffect(() => {
    if (!state || state.ok) return;
    countFilled();
    const el = state.field ? document.getElementById(state.field) : null;
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    }
    navigator.vibrate?.(60);
  }, [state]);

  if (state?.ok) return <Success ok={state.ok} />;
  if (closed) return <FormClosed />;

  const err = (f: string) => (state?.field === f ? state.error : undefined);
  const val = (f: string) => state?.values?.[f] ?? "";
  const progress = Math.round((filled / REQUIRED.length) * 100);

  return (
    <form
      ref={formRef}
      key={JSON.stringify(state?.values ?? {})}
      action={action}
      onChange={countFilled}
      className="space-y-4"
      noValidate
    >
      {/* Honeypot: hidden from people, bots fill it in */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" />

      {/* Progress */}
      <div className="glass sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-4 border-b border-border/60 px-4 py-2.5 md:top-[calc(3.5rem+env(safe-area-inset-top))]">
        <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
          <span className="text-muted-foreground">{filled === REQUIRED.length ? "All done — ready to submit" : "Fill in all fields"}</span>
          <span className="tabular text-primary">
            {filled} of {REQUIRED.length}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full transition-[width] duration-500 ease-out", filled === REQUIRED.length ? "bg-success" : "bg-primary")}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <Step n={1} title="Roll number" icon={<IdCardIcon />}>
        <Field id="roll_no" label="Your complete roll number" hint="e.g. CAR-F26-01" error={err("roll_no")}>
          <Input
            id="roll_no"
            name="roll_no"
            value={roll}
            onChange={(e) => setRoll(e.target.value.toUpperCase())}
            placeholder="CAR-F26-01"
            autoComplete="off"
            autoCapitalize="characters"
            enterKeyHint="next"
            aria-invalid={!!err("roll_no") || !!placement?.error}
            className="h-12 rounded-xl font-mono text-lg tracking-wider uppercase"
            required
          />
        </Field>
        {placement &&
          (placement.error ? (
            <p key={placement.error} className="anim-fade-up flex items-center gap-1.5 rounded-xl bg-destructive/8 px-3 py-2.5 text-sm font-medium text-destructive">
              <TriangleAlertIcon className="size-4 shrink-0" /> {placement.error}
            </p>
          ) : (
            <div key={placement.roll} className={cn("anim-pop flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold", deptTheme(placement.code!).soft)}>
              <CheckCircle2Icon className="size-5 shrink-0" />
              <span className="min-w-0">
                BS {placement.department}
                <span className="block text-xs font-medium opacity-80">
                  {placement.section ? `Section ${placement.section} · ` : ""}
                  {placement.batch}
                </span>
              </span>
            </div>
          ))}
      </Step>

      <Step n={2} title="Personal details" icon={<UserRoundIcon />}>
        <Field id="full_name" label="Full name" error={err("full_name")}>
          <Input id="full_name" name="full_name" defaultValue={val("full_name")} autoComplete="name" autoCapitalize="words" enterKeyHint="next" aria-invalid={!!err("full_name")} className="h-12 rounded-xl" required />
        </Field>
        <Field id="father_name" label="Father’s name" error={err("father_name")}>
          <Input id="father_name" name="father_name" defaultValue={val("father_name")} autoComplete="off" autoCapitalize="words" enterKeyHint="next" aria-invalid={!!err("father_name")} className="h-12 rounded-xl" required />
        </Field>
        <Field id="gender" label="Gender" error={err("gender")}>
          <input type="hidden" name="gender" value={gender} />
          <div id="gender" tabIndex={-1} role="radiogroup" aria-label="Gender" className="grid grid-cols-2 gap-2 outline-none">
            {[
              ["male", "Male"],
              ["female", "Female"],
            ].map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={gender === v}
                onClick={() => {
                  setGender(v!);
                  requestAnimationFrame(countFilled);
                }}
                className={cn(
                  "pressable h-12 rounded-xl border text-[15px] font-semibold transition-colors",
                  gender === v ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25" : "border-input bg-background text-foreground hover:bg-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </Field>
      </Step>

      <Step n={3} title="Contact details" icon={<MailIcon />}>
        <Field id="cnic" label="CNIC / B-Form number" hint="13 digits — dashes are added for you" error={err("cnic")}>
          <Input
            id="cnic"
            name="cnic"
            defaultValue={val("cnic")}
            inputMode="numeric"
            placeholder="17301-1234567-1"
            autoComplete="off"
            enterKeyHint="next"
            onInput={(e) => (e.currentTarget.value = formatCnic(e.currentTarget.value))}
            aria-invalid={!!err("cnic")}
            className="h-12 rounded-xl font-mono tracking-wide"
            required
          />
        </Field>
        <Field id="phone" label="Mobile number" error={err("phone")}>
          <Input
            id="phone"
            name="phone"
            defaultValue={val("phone")}
            type="tel"
            inputMode="tel"
            placeholder="0300-1234567"
            autoComplete="tel"
            enterKeyHint="next"
            onInput={(e) => (e.currentTarget.value = formatPhone(e.currentTarget.value))}
            aria-invalid={!!err("phone")}
            className="h-12 rounded-xl font-mono tracking-wide"
            required
          />
        </Field>
        <div className="space-y-4 rounded-2xl border border-primary/20 bg-primary/5 p-3.5">
          <p className="flex gap-2 text-[13px] leading-snug font-medium text-primary">
            <MailIcon className="mt-0.5 size-4 shrink-0" />
            Your attendance reports will be sent to this email. Type it carefully.
          </p>
          <Field id="email" label="Email" error={err("email")}>
            <Input id="email" name="email" defaultValue={val("email")} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" enterKeyHint="next" placeholder="name@gmail.com" aria-invalid={!!err("email")} className="h-12 rounded-xl bg-background" required />
          </Field>
          <Field id="email_confirm" label="Type your email again" error={err("email_confirm")}>
            <Input
              id="email_confirm"
              name="email_confirm"
              defaultValue={val("email_confirm")}
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              enterKeyHint="done"
              onPaste={(e) => e.preventDefault()}
              aria-invalid={!!err("email_confirm")}
              className="h-12 rounded-xl bg-background"
              required
            />
          </Field>
        </div>
      </Step>

      {state?.error && !state.field && (
        <p key={state.error} className="anim-shake flex items-center gap-2 rounded-2xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
          <TriangleAlertIcon className="size-4 shrink-0" /> {state.error}
        </p>
      )}

      <Button type="submit" size="lg" className="pressable bg-brand-gradient h-14 w-full rounded-2xl text-base font-semibold shadow-lg shadow-indigo-500/30" disabled={pending}>
        {pending ? (
          <>
            <Loader2Icon className="animate-spin" /> Submitting…
          </>
        ) : (
          <>
            <SendIcon /> Submit my details
          </>
        )}
      </Button>
      <p className="px-4 text-center text-xs text-muted-foreground">You can submit this form only once. Please check your details before submitting.</p>
    </form>
  );
}

function FormClosed() {
  return (
    <div className="surface anim-fade-up flex flex-col items-center rounded-3xl px-6 py-10 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-rose-50 text-rose-600">
        <AlarmClockOffIcon className="size-8" />
      </div>
      <h2 className="mt-4 text-xl font-bold tracking-tight">The form is closed</h2>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">The last time to submit has passed. If you haven’t submitted, please contact your teacher.</p>
      <Button size="lg" nativeButton={false} render={<Link href="/status" />} variant="outline" className="mt-6 h-11 rounded-2xl">
        Check if your data was received <ArrowRightIcon />
      </Button>
    </div>
  );
}

const CONFETTI = ["#6366f1", "#22c55e", "#f59e0b", "#ec4899", "#0ea5e9", "#a855f7"];

export function Success({ ok }: { ok: NonNullable<NonNullable<InfoFormState>["ok"]> }) {
  useEffect(() => {
    navigator.vibrate?.([30, 60, 30]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  const statusHref = `/status?dept=${ok.roll.split("-")[0]}${ok.section ? `&section=${ok.section}` : ""}&q=${ok.roll}`;

  return (
    <div className="surface relative overflow-hidden rounded-3xl px-6 pt-10 pb-8 text-center">
      {/* Check mark with ring + confetti */}
      <div className="relative mx-auto size-24">
        <span className="anim-ring absolute inset-0 rounded-full bg-success/30" />
        {Array.from({ length: 16 }, (_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const d = 70 + (i % 3) * 18;
          return (
            <span
              key={i}
              className="confetti"
              style={
                {
                  background: CONFETTI[i % CONFETTI.length],
                  "--x": `${Math.cos(a) * d}px`,
                  "--y": `${Math.sin(a) * d}px`,
                  "--r": `${(i % 2 ? 1 : -1) * (180 + i * 20)}deg`,
                  borderRadius: i % 3 === 0 ? "9999px" : "2px",
                } as React.CSSProperties
              }
            />
          );
        })}
        <div className="anim-pop relative flex size-24 items-center justify-center rounded-full bg-success shadow-xl shadow-success/30">
          <svg viewBox="0 0 24 24" className="size-12 text-white" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
            <path className="anim-draw" d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </div>
      </div>

      <div className="stagger mt-6 flex flex-col items-center">
        <h2 className="text-2xl font-bold tracking-tight">Thank you, {ok.name.split(" ")[0]}!</h2>
        <p className="mt-1 text-sm text-muted-foreground">Your details have been received.</p>

        <div className="mt-6 w-full max-w-sm overflow-hidden rounded-2xl border text-left text-sm">
          {[
            ["Roll number", <span key="r" className="font-mono font-semibold">{ok.roll}</span>],
            ["Department", `BS ${ok.department}${ok.section ? ` · Section ${ok.section}` : ""}`],
            ["Batch", ok.batch],
          ].map(([k, v], i) => (
            <div key={i} className="flex items-center justify-between gap-3 border-b px-4 py-3 last:border-b-0">
              <span className="text-muted-foreground">{k}</span>
              <span className="text-right font-medium">{v}</span>
            </div>
          ))}
        </div>

        <Button
          size="lg"
          nativeButton={false}
          render={<Link href={statusHref} />}
          className="pressable bg-brand-gradient mt-6 h-12 w-full max-w-sm rounded-2xl text-[15px] font-semibold shadow-lg shadow-indigo-500/25"
        >
          Check your data <ArrowRightIcon />
        </Button>
        <p className="mt-4 max-w-xs text-xs text-muted-foreground">Attendance reports will be sent to your email. If anything is wrong, tell your teacher.</p>
      </div>
    </div>
  );
}
