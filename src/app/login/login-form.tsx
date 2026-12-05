"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon, ArrowRightIcon, CheckCircle2Icon, EyeIcon, EyeOffIcon, LockIcon, Loader2Icon, LogInIcon, MailIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { forgotPassword, signIn } from "@/features/auth/actions";

export function LoginForm({ showFormLink = true }: { showFormLink?: boolean } = {}) {
  const [state, action, pending] = useActionState(signIn, undefined);
  const [forgot, setForgot] = useState(false);
  const [show, setShow] = useState(false);

  if (forgot) return <ForgotPassword onBack={() => setForgot(false)} />;

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <input type="hidden" name="mode" value="teacher" />
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <MailIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="email" name="email" type="email" inputMode="email" autoCapitalize="none" autoComplete="username" placeholder="you@example.com" className="h-12 rounded-xl pl-10" required />
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <button type="button" onClick={() => setForgot(true)} className="text-xs font-medium text-primary hover:underline">
              Forgot password?
            </button>
          </div>
          <div className="relative">
            <LockIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" placeholder="••••••••" className="h-12 rounded-xl px-10" required />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
            >
              {show ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </button>
          </div>
        </div>
        {state?.error && (
          <p role="alert" className="anim-shake rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {state.error}
          </p>
        )}
        <Button type="submit" className="pressable bg-brand-gradient h-12 w-full rounded-xl text-[15px] font-semibold shadow-lg shadow-indigo-500/25" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : <LogInIcon />}
          {pending ? "Signing in…" : "Sign in"}
        </Button>
        <p className="text-center text-xs text-muted-foreground">Students who received an email: sign in with your emailed username (email) and password.</p>
      </form>

      {showFormLink && (
      <Link href="/form" className="surface lift flex items-center justify-between rounded-2xl px-4 py-3.5 text-sm transition-colors hover:bg-muted/50">
        <span>
          <span className="block font-medium">Haven’t filled in the student form?</span>
          <span className="text-muted-foreground">Fill it in or check whether your data was received.</span>
        </span>
        <ArrowRightIcon className="size-4 shrink-0 text-brand" />
      </Link>
      )}
    </div>
  );
}

function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [state, action, pending] = useActionState(forgotPassword, undefined);
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Back to sign in
      </button>
      {state?.ok ? (
        <div className="anim-fade-up flex flex-col items-center py-4 text-center">
          <CheckCircle2Icon className="size-10 text-success" />
          <p className="mt-3 font-semibold">Check your email</p>
          <p className="mt-1 text-sm text-muted-foreground">If this email belongs to a student, a new password has been sent to it. Check the Spam folder too.</p>
        </div>
      ) : (
        <form action={action} className="space-y-4">
          <div>
            <h2 className="font-semibold">Forgot your password?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Students: enter the email you gave in the student form and we’ll email you a new password. Teachers: ask the administrator.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Email</Label>
            <Input id="forgot-email" name="email" type="email" inputMode="email" autoCapitalize="none" autoComplete="email" className="h-12 rounded-xl" required />
          </div>
          {state?.error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}
          <Button type="submit" className="bg-brand-gradient h-12 w-full rounded-xl" disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin" /> : <MailIcon />} Email me a new password
          </Button>
        </form>
      )}
    </div>
  );
}
