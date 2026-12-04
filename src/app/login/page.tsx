import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CalendarCheckIcon, ContactRoundIcon, MailIcon } from "lucide-react";
import { getViewer } from "@/lib/auth";
import { signOut } from "@/features/auth/actions";
import { BrandMark } from "@/components/brand/brand";
import { INSTITUTE } from "@/config/institute";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; reason?: string }> }) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) redirect("/setup");
  const sp = await searchParams;
  const viewer = await getViewer();
  if (viewer && !(viewer.profile.role === "student" && sp.error === "no-student")) {
    redirect(viewer.profile.role === "student" ? "/portal" : "/dashboard");
  }

  return (
    <main className="flex min-h-dvh items-stretch md:items-center md:justify-center md:p-8">
      <div className="flex w-full flex-col md:max-w-4xl md:flex-row md:overflow-hidden md:rounded-3xl md:shadow-2xl md:shadow-indigo-950/20">
        {/* Brand panel */}
        <section className="bg-hero relative overflow-hidden px-6 pt-[calc(env(safe-area-inset-top)+2.5rem)] pb-16 text-white md:flex md:w-[45%] md:flex-col md:justify-between md:p-10">
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.04)_1px,transparent_1px)] bg-size-[22px_22px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />
          <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-indigo-400/30 blur-3xl" />
          <div className="relative flex flex-col items-center text-center md:items-start md:text-left">
            <BrandMark size={76} className="anim-pop rounded-2xl p-1 shadow-xl ring-4 ring-white/15" />
            <h1 className="mt-5 text-2xl font-bold tracking-tight">{INSTITUTE.name}</h1>
            <p className="mt-1 text-sm text-indigo-100/80">Attendance system</p>
          </div>
          <ul className="relative mt-8 hidden space-y-4 text-sm text-indigo-50/90 md:block">
            <li className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                <CalendarCheckIcon className="size-4" />
              </span>
              Live attendance for every class
            </li>
            <li className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                <ContactRoundIcon className="size-4" />
              </span>
              Your student ID card, always with you
            </li>
            <li className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                <MailIcon className="size-4" />
              </span>
              Reports straight to your email
            </li>
          </ul>
        </section>

        {/* Form */}
        <section className="relative -mt-8 flex-1 rounded-t-3xl bg-background px-5 pt-7 pb-[calc(env(safe-area-inset-bottom)+2rem)] md:mt-0 md:flex md:flex-col md:justify-center md:rounded-none md:p-10">
          <div className="page-enter mx-auto w-full max-w-sm">
            <h2 className="text-2xl font-bold tracking-tight">Welcome back</h2>
            <p className="mt-1 mb-6 text-sm text-muted-foreground">Sign in with your email and password.</p>
            {sp.reason === "other-device" && !viewer && (
              <div role="status" className="mb-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Signed out on this device</p>
                <p className="mt-0.5 opacity-90">
                  Your account was opened on another device. Only one device can stay signed in at a time — sign in again to use this device instead.
                </p>
              </div>
            )}
            {viewer && sp.error === "no-student" ? (
              <div className="space-y-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
                <p className="font-semibold text-destructive">Student record not found</p>
                <p className="text-muted-foreground">
                  This login isn’t linked to an active student record right now. Sign out and try again, or contact your teacher.
                </p>
                <form action={signOut}>
                  <button type="submit" className="h-10 w-full rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
                    Sign out
                  </button>
                </form>
              </div>
            ) : (
              <LoginForm />
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
