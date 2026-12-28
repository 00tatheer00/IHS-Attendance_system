import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRightIcon, ClipboardCheckIcon, ClipboardPenIcon, LogInIcon, SearchIcon, SparklesIcon } from "lucide-react";
import { getViewer } from "@/lib/auth";
import { BrandMark } from "@/components/brand/brand";
import { getPublicDepartmentCards } from "@/lib/public";
import { DepartmentCards } from "@/components/common/department-cards";
import { InstallPrompt } from "@/components/pwa/install-prompt";
import { PUBLIC_PORTAL, STUDENT_FORM_DEADLINE, studentFormOpen } from "@/config/institute";
import { LoginForm } from "@/app/login/login-form";

export const metadata: Metadata = { title: PUBLIC_PORTAL.enabled ? "Check your attendance" : "Student sign in" };

export default async function PublicHome() {
  if (!PUBLIC_PORTAL.enabled) {
    const viewer = await getViewer();
    if (viewer) {
      redirect(
        viewer.profile.role === "student"
          ? viewer.profile.must_change_password
            ? "/portal/password"
            : "/portal"
          : "/dashboard",
      );
    }
    return <StudentHome />;
  }
  const departments = await getPublicDepartmentCards();
  const total = departments.filter((d) => !d.locked).reduce((a, d) => a + d.count, 0);

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="bg-hero relative overflow-hidden rounded-3xl p-6 text-white shadow-2xl shadow-indigo-950/25">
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

/** Main page while the public attendance pages are closed: students sign in; those who haven't filled the form get a button to it. */
function StudentHome() {
  const formOpen = studentFormOpen();
  const closes = STUDENT_FORM_DEADLINE
    ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(
        new Date(STUDENT_FORM_DEADLINE),
      )
    : null;
  return (
    <div className="space-y-5">
      <section className="bg-hero relative overflow-hidden rounded-3xl px-6 pt-7 pb-16 text-center text-white shadow-2xl shadow-indigo-950/25">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.04)_1px,transparent_1px)] bg-size-[22px_22px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />
        <div className="pointer-events-none absolute -top-20 -right-16 size-64 rounded-full bg-indigo-400/30 blur-3xl" />
        <BrandMark size={64} className="anim-pop relative mx-auto rounded-2xl p-1 shadow-xl ring-4 ring-white/15" />
        <h1 className="relative mt-4 text-2xl font-bold tracking-tight">Please sign in</h1>
        <p className="relative mt-1 text-sm text-indigo-100/85">See your attendance and your student ID card.</p>
      </section>

      <section className="surface anim-fade-up relative z-10 mx-1 -mt-12 rounded-3xl p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <LogInIcon className="size-4 text-primary" /> Student sign in
        </div>
        <LoginForm showFormLink={false} />
        {formOpen && (
          <div className="mt-4 border-t pt-4">
            <Link
              href="/form"
              className="pressable bg-brand-gradient inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-semibold text-white shadow-lg shadow-indigo-500/25"
            >
              <ClipboardPenIcon className="size-4" /> Fill in the student form <ArrowRightIcon className="size-4" />
            </Link>
          </div>
        )}
      </section>

      {formOpen && (
        <section className="surface overflow-hidden rounded-3xl">
          <div className="flex items-start gap-3 p-5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
              <ClipboardPenIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-semibold">Haven’t filled in the student form?</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Fill it in first — your login details will then be emailed to you.{closes ? ` Open until ${closes}.` : ""}
              </p>
            </div>
          </div>
          <div className="grid gap-2 border-t bg-muted/30 p-3 sm:grid-cols-2">
            <Link
              href="/form"
              className="pressable bg-brand-gradient inline-flex h-12 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold text-white shadow-lg shadow-indigo-500/25"
            >
              <ClipboardPenIcon className="size-4" /> Fill in the form <ArrowRightIcon className="size-4" />
            </Link>
            <Link href="/status" className="pressable inline-flex h-12 items-center justify-center gap-2 rounded-xl border bg-card text-sm font-semibold hover:bg-muted">
              <ClipboardCheckIcon className="size-4" /> Check if your data was received
            </Link>
          </div>
        </section>
      )}

      <InstallPrompt />
    </div>
  );
}
