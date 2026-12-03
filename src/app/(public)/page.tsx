import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, ClipboardCheckIcon, ClipboardPenIcon, LogInIcon, SearchIcon, SparklesIcon } from "lucide-react";
import { getPublicDepartmentCards } from "@/lib/public";
import { DepartmentCards } from "@/components/common/department-cards";
import { InstallPrompt } from "@/components/pwa/install-prompt";
import { PUBLIC_PORTAL } from "@/config/institute";
import { createAdminClient } from "@/lib/supabase/server";
import { StudentInfoForm } from "./student-info-form";
import { FormCountdown } from "@/components/common/countdown";

export const metadata: Metadata = { title: PUBLIC_PORTAL.enabled ? "Check your attendance" : "Student information form" };

export default async function PublicHome() {
  if (!PUBLIC_PORTAL.enabled) return <StudentFormPage />;
  const departments = await getPublicDepartmentCards();
  const total = departments.filter((d) => !d.locked).reduce((a, d) => a + d.count, 0);

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="bg-hero relative overflow-hidden rounded-[28px] p-6 text-white shadow-2xl shadow-indigo-950/25">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.04)_1px,transparent_1px)] bg-size-[22px_22px] [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium ring-1 ring-white/15 backdrop-blur">
            <SparklesIcon className="size-3.5 text-amber-300" /> {total} students · live attendance
          </span>
          <h1 className="mt-3 text-2xl leading-tight font-bold tracking-tight sm:text-3xl">Check your attendance</h1>
          <p className="mt-1 text-sm text-indigo-100/80">Pick your department or search your name — no login needed.</p>
          <Link
            href="/search"
            className="pressable mt-5 flex h-13 items-center gap-3 rounded-2xl bg-white px-4 text-[15px] text-muted-foreground shadow-xl shadow-indigo-950/30 transition-shadow hover:shadow-indigo-400/30"
          >
            <SearchIcon className="size-5 text-indigo-600" />
            Search name or roll number…
          </Link>
        </div>
      </section>

      <section>
        <h2 className="mb-3 px-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Departments</h2>
        <DepartmentCards
          items={departments.map((d) => ({
            key: d.id,
            href: `/d/${d.code}`,
            code: d.code,
            name: d.name,
            subtitle: `BS ${d.name}`,
            count: d.count,
            locked: d.locked,
            lockedNote: "Not available yet",
          }))}
        />
      </section>

      <InstallPrompt />
    </div>
  );
}

/** Shown while the student side is closed: the one-time student information form. */
async function StudentFormPage() {
  const db = createAdminClient();
  const [{ data: departments }, { data: batches }] = await Promise.all([
    db.from("departments").select("code, name, has_sections, is_locked").order("name"),
    db.from("batches").select("intake_code, name"),
  ]);
  return (
    <div className="space-y-5">
      <section className="bg-hero relative overflow-hidden rounded-[28px] p-6 pb-14 text-white shadow-2xl shadow-indigo-950/25">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.04)_1px,transparent_1px)] bg-size-[22px_22px] [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium ring-1 ring-white/15 backdrop-blur">
            <ClipboardPenIcon className="size-3.5 text-amber-300" /> Takes 2 minutes
          </span>
          <h1 className="mt-3 text-2xl leading-tight font-bold tracking-tight sm:text-3xl">Student information form</h1>
          <p className="mt-1 text-sm text-indigo-100/80">Fill in your details once. Your department is picked from your roll number.</p>
          <Link
            href="/status"
            className="pressable mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-semibold text-indigo-950 shadow-sm hover:bg-white/90"
          >
            <ClipboardCheckIcon className="size-4" /> Check if your data is received
          </Link>
        </div>
      </section>
      <FormCountdown className="relative z-10 mx-2 -mt-14" />
      <div className="surface flex flex-col gap-3 rounded-2xl border-indigo-200/80 bg-indigo-50/70 p-4 sm:flex-row sm:items-center dark:border-indigo-900/60 dark:bg-indigo-950/30">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <LogInIcon className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">Already received your login email?</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Students who received an email should sign in to their account using their emailed username (email) and password.
            </p>
          </div>
        </div>
        <Link
          href="/login"
          className="pressable inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          Sign in <ArrowRightIcon className="size-4" />
        </Link>
      </div>
      <StudentInfoForm departments={departments ?? []} batches={batches ?? []} />
    </div>
  );
}
