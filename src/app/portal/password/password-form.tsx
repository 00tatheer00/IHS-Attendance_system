"use client";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EyeIcon, EyeOffIcon, Loader2Icon, ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePassword } from "@/features/auth/actions";

export function PasswordForm() {
  const router = useRouter();
  const [state, action, pending] = useActionState(changePassword, undefined);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (state?.ok) {
      toast.success("Password changed.");
      router.replace("/portal");
      router.refresh();
    }
  }, [state, router]);

  return (
    <form action={action} className="surface space-y-4 rounded-3xl p-5">
      <div className="space-y-1.5">
        <Label htmlFor="password">New password</Label>
        <div className="relative">
          <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="new-password" minLength={8} className="h-12 pr-11" required />
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground">
            {show ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
          </button>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">Confirm password</Label>
        <Input id="confirm" name="confirm" type={show ? "text" : "password"} autoComplete="new-password" className="h-12" required />
      </div>
      {state?.error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}
      <Button type="submit" className="bg-brand-gradient h-12 w-full rounded-xl text-[15px]" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <ShieldCheckIcon />}
        Save password
      </Button>
    </form>
  );
}
