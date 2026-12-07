"use client";
import { useActionState, useEffect, useState } from "react";
import { EyeIcon, EyeOffIcon, Loader2Icon, ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePassword, type PasswordState } from "@/features/auth/actions";
import { cn } from "@/lib/utils";

export function PasswordForm({ email, first }: { email: string; first: boolean }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, undefined);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (state?.ok) {
      toast.success("Password changed.");
      // Full load so the fresh sign-in cookies are used everywhere
      window.location.replace("/portal");
    }
  }, [state]);

  const err = (f: string) => (state?.field === f ? state.error : undefined);
  const type = show ? "text" : "password";
  const eye = (
    <button
      type="button"
      onClick={() => setShow((v) => !v)}
      aria-label={show ? "Hide passwords" : "Show passwords"}
      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
    >
      {show ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
    </button>
  );

  return (
    <form action={action} className="surface space-y-4 rounded-3xl p-5">
      <div className="space-y-1.5">
        <Label htmlFor="pw-email">Email</Label>
        <Input
          id="pw-email"
          name="email"
          type="email"
          defaultValue={email}
          readOnly={!!email}
          autoComplete="username"
          className={cn("h-12", email && "bg-muted/60 text-muted-foreground")}
          required
        />
      </div>
      <div className={cn("space-y-1.5", err("current") && "anim-shake")}>
        <Label htmlFor="current">{first ? "Password from your email" : "Current password"}</Label>
        <div className="relative">
          <Input id="current" name="current" type={type} autoComplete="current-password" className="h-12 pr-11 font-mono" aria-invalid={!!err("current")} required />
          {eye}
        </div>
        {err("current") && <p className="text-xs font-medium text-destructive">{err("current")}</p>}
      </div>
      <div className={cn("space-y-1.5", err("password") && "anim-shake")}>
        <Label htmlFor="password">New password</Label>
        <Input id="password" name="password" type={type} autoComplete="new-password" minLength={8} className="h-12" aria-invalid={!!err("password")} required />
        <p className={cn("text-xs", err("password") ? "font-medium text-destructive" : "text-muted-foreground")}>{err("password") ?? "At least 8 characters."}</p>
      </div>
      <div className={cn("space-y-1.5", err("confirm") && "anim-shake")}>
        <Label htmlFor="confirm">Type the new password again</Label>
        <Input id="confirm" name="confirm" type={type} autoComplete="new-password" className="h-12" aria-invalid={!!err("confirm")} required />
        {err("confirm") && <p className="text-xs font-medium text-destructive">{err("confirm")}</p>}
      </div>
      {state?.error && !state.field && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" className="bg-brand-gradient h-12 w-full rounded-xl text-[15px]" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <ShieldCheckIcon />}
        Save password
      </Button>
    </form>
  );
}
