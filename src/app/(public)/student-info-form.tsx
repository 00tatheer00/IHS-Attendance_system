"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { AlarmClockOffIcon, ArrowRightIcon, CheckCircle2Icon, ChevronDownIcon, IdCardIcon, Loader2Icon, MailIcon, SearchIcon, SendIcon, TriangleAlertIcon, UserCheckIcon, UserRoundIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/common/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { departmentList, lookupRoll, submitStudentInfo, type InfoFormState, type RollLookup } from "@/features/student-info/actions";
import { normalizeRoll } from "@/features/student-info/roll";
import { deptTheme } from "@/lib/dept-theme";
import { cn } from "@/lib/utils";
import { useFormClosed } from "@/components/common/countdown";
import { STUDENT_FORM_INTAKE } from "@/config/institute";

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

export function StudentInfoForm({ departments }: Props) {
  const [state, action, pending] = useActionState<InfoFormState, FormData>(submitStudentInfo, undefined);
  // Roll number = department (dropdown) + fixed intake + the number the student types
  const [deptCode, setDeptCode] = useState(() => (state?.values?.roll_no ?? "").split("-")[0] ?? "");
  const [rollNum, setRollNum] = useState(() => (state?.values?.roll_no ?? "").split("-")[2] ?? "");
  const roll = deptCode && rollNum ? `${deptCode}-${STUDENT_FORM_INTAKE}-${rollNum}` : "";
  const openDepts = departments.filter((d) => !d.is_locked);
  const pickRoll = (r: string) => {
    const [c, , n] = r.split("-");
    setDeptCode(c ?? "");
    setRollNum(n ?? "");
  };
  const [gender, setGender] = useState(state?.values?.gender ?? "");
  const [filled, setFilled] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const closed = useFormClosed();

  // Look the roll number up on the class list as the student types
  const rollNorm = normalizeRoll(roll);
  const [lookup, setLookup] = useState<RollLookup | null>(null);
  const [confirmedRoll, setConfirmedRoll] = useState<string | null>(() => normalizeRoll(state?.values?.roll_no ?? ""));
  const [finder, setFinder] = useState(false);
  useEffect(() => {
    if (!rollNorm) return;
    let stale = false;
    const t = setTimeout(async () => {
      let r: RollLookup;
      try {
        r = await lookupRoll(rollNorm);
      } catch {
        r = { status: "error", roll: rollNorm };
      }
      if (!stale) setLookup(r);
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [rollNorm]);
  const current = lookup && "roll" in lookup && lookup.roll === rollNorm ? lookup : null;
  const confirmed = !!rollNorm && confirmedRoll === rollNorm && (current?.status === "found" || current?.status === "reentry" || current?.status === "new");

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

      <Step n={1} title="Find yourself" icon={<IdCardIcon />}>
        <input type="hidden" name="roll_no" value={roll} />
        <Field id="roll_no" label="Your roll number" hint="Choose your department, then type only your number" error={err("roll_no")}>
          <div
            className={cn(
              "flex h-14 items-stretch overflow-hidden rounded-xl border bg-background shadow-xs transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30",
              (err("roll_no") || current?.status === "not_found") && "border-destructive ring-3 ring-destructive/20",
            )}
          >
            {/* Department: a real <select> laid over a box that shows just the code */}
            <label className="relative flex w-[30%] min-w-24 shrink-0 cursor-pointer items-center justify-between gap-1 border-r bg-muted/60 px-3">
              <span className={cn("font-mono text-lg font-bold tracking-wider", !deptCode && "text-sm font-semibold tracking-normal text-muted-foreground")}>
                {deptCode || "Dept"}
              </span>
              <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
              <select
                aria-label="Department"
                value={deptCode}
                onChange={(e) => {
                  setDeptCode(e.target.value);
                  setConfirmedRoll(null);
                  if (e.target.value) requestAnimationFrame(() => document.getElementById("roll_no")?.focus());
                }}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                <option value="">Choose your department</option>
                {openDepts.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </label>
            <span className="flex shrink-0 items-center pl-2.5 font-mono text-lg font-semibold tracking-wider whitespace-nowrap text-muted-foreground">
              -{STUDENT_FORM_INTAKE}-
            </span>
            <input
              id="roll_no"
              value={rollNum}
              onChange={(e) => {
                setRollNum(e.target.value.replace(/\D/g, "").slice(0, 3));
                setConfirmedRoll(null);
              }}
              onFocus={(e) => {
                if (!deptCode) {
                  e.currentTarget.blur();
                  e.currentTarget.closest("div")?.querySelector("select")?.showPicker?.();
                }
              }}
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="07"
              autoComplete="off"
              enterKeyHint="search"
              aria-label="Roll number (digits only)"
              className="w-full min-w-0 bg-transparent pr-3 font-mono text-lg font-semibold tracking-wider outline-none placeholder:text-muted-foreground/50"
            />
          </div>
        </Field>
        {deptCode && (
          <p className="-mt-2 px-1 text-xs text-muted-foreground">
            {openDepts.find((d) => d.code === deptCode)?.name}: your roll number is <span className="font-mono font-semibold text-foreground">{deptCode}-{STUDENT_FORM_INTAKE}-{rollNum ? rollNum.padStart(2, "0") : "__"}</span>
          </p>
        )}

        {rollNorm && !current && (
          <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" /> Looking you up…
          </p>
        )}

        {current?.status === "found" &&
          (confirmed ? (
            <div key="ok" className={cn("anim-pop flex items-center gap-3 rounded-2xl px-4 py-3", deptTheme(current.code).soft)}>
              <UserCheckIcon className="size-6 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{current.name}</div>
                <div className="truncate text-xs font-medium opacity-80">
                  BS {current.department}
                  {current.section ? ` · Section ${current.section}` : ""} · {current.batch}
                </div>
              </div>
              <button type="button" onClick={() => setConfirmedRoll(null)} className="shrink-0 text-xs font-semibold underline underline-offset-2">
                Change
              </button>
            </div>
          ) : (
            <div key={current.roll} className="anim-pop overflow-hidden rounded-2xl border-2 border-primary/30">
              <div className={cn("px-4 py-3", deptTheme(current.code).soft)}>
                <p className="text-xs font-semibold tracking-wide uppercase opacity-80">Is this you?</p>
                <p className="mt-0.5 text-lg font-bold">{current.name}</p>
                <p className="text-sm font-medium opacity-90">
                  BS {current.department}
                  {current.section ? ` · Section ${current.section}` : ""} · {current.batch}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 bg-card p-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-xl"
                  onClick={() => {
                    setRollNum("");
                    document.getElementById("roll_no")?.focus();
                  }}
                >
                  No, not me
                </Button>
                <Button
                  type="button"
                  className="h-11 rounded-xl"
                  onClick={() => {
                    setConfirmedRoll(current.roll);
                    requestAnimationFrame(() => {
                      countFilled();
                      document.getElementById("full_name")?.scrollIntoView({ behavior: "smooth", block: "center" });
                    });
                  }}
                >
                  <CheckCircle2Icon /> Yes, that’s me
                </Button>
              </div>
            </div>
          ))}

        {(current?.status === "reentry" || current?.status === "new") &&
          (confirmed ? (
            <div key="re-ok" className={cn("anim-pop flex items-center gap-3 rounded-2xl px-4 py-3", deptTheme(current.code).soft)}>
              <UserCheckIcon className="size-6 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-mono font-semibold">{current.roll}</div>
                <div className="truncate text-xs font-medium opacity-80">
                  BS {current.department}
                  {current.section ? ` · Section ${current.section}` : ""} · {current.batch}
                </div>
              </div>
              <button type="button" onClick={() => setConfirmedRoll(null)} className="shrink-0 text-xs font-semibold underline underline-offset-2">
                Change
              </button>
            </div>
          ) : (
            <div key={`re-${current.roll}`} className="anim-pop overflow-hidden rounded-2xl border-2 border-primary/30">
              <div className={cn("px-4 py-3", deptTheme(current.code).soft)}>
                <p className="text-xs font-semibold tracking-wide uppercase opacity-80">
                  {current.status === "new" ? "You’re not on the class list yet" : "Fill in the form again"}
                </p>
                <p className="mt-0.5 font-mono text-lg font-bold">{current.roll}</p>
                <p className="text-sm font-medium opacity-90">
                  BS {current.department}
                  {current.section ? ` · Section ${current.section}` : ""} · {current.batch}
                </p>
                <p className="mt-1 text-xs opacity-80">
                  {current.status === "new"
                    ? "Check your department and number carefully — you will be added to this class."
                    : "Your teacher reset your entry. Is this your roll number?"}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 bg-card p-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-xl"
                  onClick={() => {
                    setRollNum("");
                    document.getElementById("roll_no")?.focus();
                  }}
                >
                  {current.status === "new" ? "Change number" : "No"}
                </Button>
                <Button
                  type="button"
                  className="h-11 rounded-xl"
                  onClick={() => {
                    setConfirmedRoll(current.roll);
                    requestAnimationFrame(() => {
                      countFilled();
                      document.getElementById("full_name")?.scrollIntoView({ behavior: "smooth", block: "center" });
                    });
                  }}
                >
                  <CheckCircle2Icon /> {current.status === "new" ? "Add me" : "Yes, it’s mine"}
                </Button>
              </div>
            </div>
          ))}

        {current?.status === "submitted" && (
          <div key="sub" className="anim-fade-up rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <p className="font-semibold">{current.name} has already submitted the form.</p>
            <p className="mt-0.5">
              If that’s not you, check your roll number. To change your details, tell your teacher. If you received your login email,{" "}
              <Link href="/login" className="font-semibold underline underline-offset-2">
                sign in with your username and password
              </Link>
              .
            </p>
          </div>
        )}

        {current?.status === "error" && (
          <p key="err" className="anim-fade-up flex items-center gap-2 rounded-2xl bg-muted px-4 py-3 text-sm">
            <TriangleAlertIcon className="size-4 shrink-0 text-amber-600" /> Couldn’t check right now. Check your internet and type the roll number again.
          </p>
        )}

        {current?.status === "not_found" && (
          <div key="nf" className="anim-shake rounded-2xl bg-destructive/8 px-4 py-3 text-sm text-destructive">
            <p className="flex items-center gap-1.5 font-semibold">
              <TriangleAlertIcon className="size-4 shrink-0" /> {current.roll} can’t be used
            </p>
            <p className="mt-0.5 text-destructive/90">This department or batch isn’t taking the form. Check your roll number, or ask your teacher.</p>
          </div>
        )}

        {!confirmed && (
          <button type="button" onClick={() => setFinder(true)} className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold text-primary hover:bg-primary/5">
            <SearchIcon className="size-4" /> Forgot your roll number? Find your name
          </button>
        )}
        <FindMyRoll
          open={finder}
          onOpenChange={setFinder}
          departments={openDepts}
          onPick={(r) => {
            pickRoll(r);
            setFinder(false);
          }}
        />
      </Step>

      {confirmed && (
        <>
      <Step n={2} title="Personal details" icon={<UserRoundIcon />}>
        <Field id="full_name" label="Full name" hint="Correct the spelling if needed" error={err("full_name")}>
          <Input id="full_name" name="full_name" defaultValue={val("full_name") || (current?.status === "found" ? current.name : "")} autoComplete="name" autoCapitalize="words" enterKeyHint="next" aria-invalid={!!err("full_name")} className="h-12 rounded-xl" required />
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
        </>
      )}
    </form>
  );
}

/** Pick your department, search your name, tap it → fills in your roll number. */
function FindMyRoll({
  open,
  onOpenChange,
  departments,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  departments: { code: string; name: string }[];
  onPick: (roll: string) => void;
}) {
  const [dept, setDept] = useState("");
  const [q, setQ] = useState("");
  const [list, setList] = useState<{ roll: string; name: string; section: string | null; done: boolean }[] | null>(null);
  const [loading, start] = useTransition();
  const query = q.trim().toLowerCase();
  const shown = (list ?? []).filter((r) => !query || r.name.toLowerCase().includes(query) || r.roll.toLowerCase().includes(query));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88dvh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Find your name</DialogTitle>
          <DialogDescription>Choose your department, then tap your name.</DialogDescription>
        </DialogHeader>
        <NativeSelect
          aria-label="Department"
          value={dept}
          className="[&_select]:h-11"
          onChange={(e) => {
            const code = e.target.value;
            setDept(code);
            setList(null);
            if (code)
              start(async () => {
                setList(await departmentList(code));
              });
          }}
        >
          <option value="">Choose your department…</option>
          {departments.map((d) => (
            <option key={d.code} value={d.code}>
              BS {d.name}
            </option>
          ))}
        </NativeSelect>
        {dept && (
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type your name" className="h-11 rounded-xl pl-9" type="search" />
          </div>
        )}
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {loading && (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin" /> Loading the class list…
            </p>
          )}
          {list && (
            <ul className="divide-y rounded-2xl border">
              {shown.map((r) => (
                <li key={r.roll}>
                  <button
                    type="button"
                    disabled={r.done}
                    onClick={() => onPick(r.roll)}
                    className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-muted disabled:opacity-60"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{r.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {r.roll}
                        {r.section ? ` · Section ${r.section}` : ""}
                      </span>
                    </span>
                    {r.done ? (
                      <span className="text-xs font-semibold text-success">Submitted</span>
                    ) : (
                      <ArrowRightIcon className="size-4 text-muted-foreground" />
                    )}
                  </button>
                </li>
              ))}
              {!shown.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No name found. Ask your teacher.</li>}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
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
      <Button size="lg" nativeButton={false} render={<Link href="/login" />} className="mt-6 h-11 w-full max-w-xs rounded-2xl">
        Student sign in <ArrowRightIcon />
      </Button>
      <p className="mt-2 max-w-xs text-xs text-muted-foreground">Use the email and password that were emailed to you.</p>
      <Button size="lg" nativeButton={false} render={<Link href="/status" />} variant="outline" className="mt-4 h-11 w-full max-w-xs rounded-2xl">
        Check if your data was received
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
          render={<Link href={ok.loginEmailed ? "/login" : statusHref} />}
          className="pressable bg-brand-gradient mt-6 h-12 w-full max-w-sm rounded-2xl text-[15px] font-semibold shadow-lg shadow-indigo-500/25"
        >
          {ok.loginEmailed ? "Sign in with your email & password" : "Check your data"} <ArrowRightIcon />
        </Button>
        {ok.loginEmailed && (
          <Link href={statusHref} className="mt-3 text-xs font-medium text-primary underline underline-offset-2">
            Check submission status
          </Link>
        )}
        <p className="mt-4 max-w-xs text-xs text-muted-foreground">
          {ok.loginEmailed
            ? "Your username (email) and password have been sent to your email (check Spam too). Attendance reports will also be emailed there."
            : "Your login details and attendance reports will be sent to your email. If anything is wrong, tell your teacher."}
        </p>
      </div>
    </div>
  );
}
