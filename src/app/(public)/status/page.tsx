import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, ClipboardPenIcon } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/queries";
import { DepartmentCards } from "@/components/common/department-cards";
import { deptTheme } from "@/lib/dept-theme";
import { cn } from "@/lib/utils";
import { StatusList } from "./status-list";
import { FormCountdown } from "@/components/common/countdown";

export const metadata: Metadata = { title: "Check your form status" };

interface Row {
  roll_no: string;
  full_name: string;
  info_submitted_at: string | null;
  class: { section: string | null; department: { code: string; name: string; is_locked: boolean } };
}

/**
 * Public: students check whether their form has been received. Shows ONLY
 * roll number, name and submitted / pending — never email, phone or CNIC.
 */
export default async function StatusPage({ searchParams }: { searchParams: Promise<{ dept?: string; section?: string; q?: string }> }) {
  const sp = await searchParams;
  const db = createAdminClient();
  let rows: Row[] = [];
  try {
    rows = await fetchAll<Row>((a, b) =>
      db
        .from("students")
        .select("roll_no, full_name, info_submitted_at, class:classes(section, department:departments(code, name, is_locked))")
        .eq("status", "active")
        .range(a, b) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>,
    );
  } catch (e) {
    console.error("status page:", (e as Error).message);
  }
  rows = rows.filter((r) => !r.class.department.is_locked);

  const depts = new Map<string, { code: string; name: string; total: number; done: number; sections: Set<string> }>();
  for (const r of rows) {
    const d = r.class.department;
    const e = depts.get(d.code) ?? { code: d.code, name: d.name, total: 0, done: 0, sections: new Set<string>() };
    e.total++;
    if (r.info_submitted_at) e.done++;
    if (r.class.section) e.sections.add(r.class.section);
    depts.set(d.code, e);
  }
  const dept = sp.dept ? depts.get(sp.dept.toUpperCase()) : undefined;

  if (!dept) {
    return (
      <div className="space-y-5">
        <Header />
        <h2 className="px-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Choose your department</h2>
        <DepartmentCards
          items={[...depts.values()]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((d) => ({ key: d.code, href: `/status?dept=${d.code}`, code: d.code, name: d.name, subtitle: `${d.done} of ${d.total} submitted`, count: d.total }))}
        />
      </div>
    );
  }

  const sections = [...dept.sections].sort();
  const section = sections.length ? (sections.includes(sp.section?.toUpperCase() ?? "") ? sp.section!.toUpperCase() : sections[0]!) : null;
  const list = rows
    .filter((r) => r.class.department.code === dept.code && (section === null || r.class.section === section))
    .sort((a, b) => a.roll_no.localeCompare(b.roll_no, undefined, { numeric: true }))
    .map((r) => ({ roll: r.roll_no, name: r.full_name, done: !!r.info_submitted_at }));

  return (
    <div className="space-y-5">
      <Link href="/status" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> All departments
      </Link>
      <section className={cn("rounded-3xl px-5 py-5 text-white shadow-xl shadow-black/15", deptTheme(dept.code).hero)}>
        <h1 className="text-xl font-bold tracking-tight">BS {dept.name}</h1>
        <p className="text-sm text-white/85">Find your roll number below to see if your form has been received.</p>
      </section>
      {sections.length > 1 && (
        <div className="flex gap-2">
          {sections.map((s) => (
            <Link
              key={s}
              href={`/status?dept=${dept.code}&section=${s}`}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
                s === section ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              Section {s}
            </Link>
          ))}
        </div>
      )}
      <StatusList rows={list} initialQuery={sp.q?.slice(0, 30) ?? ""} />
      <p className="text-center text-xs text-muted-foreground">
        Not received?{" "}
        <Link href="/form" className="font-medium text-primary hover:underline">
          Fill in the form
        </Link>
        . Not on the list at all? The form will add you.
      </p>
    </div>
  );
}

function Header() {
  return (
    <div>
      <section className="bg-hero relative overflow-hidden rounded-3xl p-6 pb-14 text-white shadow-2xl shadow-indigo-950/25">
        <div className="relative">
          <h1 className="text-2xl leading-tight font-bold tracking-tight">Has my form been received?</h1>
          <p className="mt-1 text-sm text-indigo-100/80">Pick your department and find your roll number.</p>
          <Link
            href="/form"
            className="pressable mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-semibold text-indigo-950 shadow-sm hover:bg-white/90"
          >
            <ClipboardPenIcon className="size-4" /> Fill in the form
          </Link>
        </div>
      </section>
      <FormCountdown className="relative z-10 mx-2 -mt-10" />
    </div>
  );
}
