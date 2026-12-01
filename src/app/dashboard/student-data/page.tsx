import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2Icon, ClipboardListIcon, ClockIcon, UsersIcon } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { fetchAll, getMyClasses } from "@/lib/queries";
import { fmtDate, fmtTime, shortClassName } from "@/lib/format";
import { deptTheme } from "@/lib/dept-theme";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/common/page-header";
import { StatCard } from "@/components/common/stat-card";
import { EmptyState } from "@/components/common/empty-state";
import { ShareLink } from "@/components/common/share-link";
import { ExcelLink } from "@/components/common/excel-link";
import { CopyListButton, RemoveStudentButton } from "./student-data-actions";
import { WhatsAppPendingButton, type PendingGroup } from "./whatsapp-pending";
import { EditStudentDialog } from "./edit-student-dialog";

export const metadata: Metadata = { title: "Student data" };

interface Row {
  id: string;
  roll_no: string;
  full_name: string;
  father_name: string | null;
  gender: string | null;
  email: string | null;
  phone: string | null;
  cnic: string | null;
  info_submitted_at: string | null;
  created_at: string;
  class_id: string;
}

type Show = "all" | "pending" | "submitted" | "check";

/** Record created by the form itself (not on the imported class list) — usually a mistyped roll number. */
const addedByForm = (r: { created_at: string; info_submitted_at: string | null }) =>
  !!r.info_submitted_at && Math.abs(Date.parse(r.info_submitted_at) - Date.parse(r.created_at)) < 60_000;

export default async function StudentDataPage({ searchParams }: { searchParams: Promise<{ dept?: string; show?: Show }> }) {
  const { supabase, profile } = await requireStaff();
  const sp = await searchParams;
  const show: Show = sp.show === "pending" || sp.show === "submitted" || sp.show === "check" ? sp.show : "all";

  const classes = (await getMyClasses(supabase, profile.role === "admin")).filter((c) => !c.department.is_locked);
  const classById = new Map(classes.map((c) => [c.id, c]));

  let rows: Row[] = [];
  let notReady = false;
  try {
    rows = await fetchAll<Row>((a, b) =>
      supabase
        .from("students")
        .select("id, roll_no, full_name, father_name, gender, email, phone, cnic, info_submitted_at, created_at, class_id")
        .eq("status", "active")
        .order("roll_no")
        .range(a, b),
    );
  } catch {
    notReady = true;
  }

  if (notReady) {
    return (
      <>
        <PageHeader title="Student data" />
        <EmptyState
          icon={<ClipboardListIcon />}
          title="One database update needed"
          description="Run the file supabase/migrations/20261130000000_student_info_form.sql in Supabase → SQL Editor, then reload this page."
        />
      </>
    );
  }

  rows = rows.filter((r) => classById.has(r.class_id)).sort((a, b) => a.roll_no.localeCompare(b.roll_no, undefined, { numeric: true }));

  // Per-department progress
  const depts = new Map<string, { code: string; name: string; total: number; done: number }>();
  for (const r of rows) {
    const d = classById.get(r.class_id)!.department;
    const e = depts.get(d.code) ?? { code: d.code, name: d.name, total: 0, done: 0 };
    e.total++;
    if (r.info_submitted_at) e.done++;
    depts.set(d.code, e);
  }
  const deptList = [...depts.values()].sort((a, b) => a.name.localeCompare(b.name));
  const dept = sp.dept && depts.has(sp.dept) ? sp.dept : null;
  const sectionsOf = (code: string) =>
    [...new Set(classes.filter((c) => c.department.code === code && c.section).map((c) => c.section!))].sort();

  const inDept = dept ? rows.filter((r) => classById.get(r.class_id)!.department.code === dept) : rows;
  const done = inDept.filter((r) => r.info_submitted_at).length;
  const pending = inDept.length - done;
  const toCheck = inDept.filter(addedByForm).length;
  const visible = inDept.filter((r) =>
    show === "all" ? true : show === "submitted" ? !!r.info_submitted_at : show === "check" ? addedByForm(r) : !r.info_submitted_at,
  );

  const href = (p: { dept?: string | null; show?: Show }) => {
    const q = new URLSearchParams();
    const d = p.dept === undefined ? dept : p.dept;
    const s = p.show ?? show;
    if (d) q.set("dept", d);
    if (s !== "all") q.set("show", s);
    const qs = q.toString();
    return `/dashboard/student-data${qs ? `?${qs}` : ""}`;
  };

  const pendingList = inDept.filter((r) => !r.info_submitted_at).map((r) => `${r.roll_no}  ${r.full_name}`).join("\n");
  // Pending students grouped by department / section for the WhatsApp message
  const pendingGroups: PendingGroup[] = [];
  {
    const byKey = new Map<string, PendingGroup>();
    for (const r of inDept.filter((x) => !x.info_submitted_at)) {
      const c = classById.get(r.class_id)!;
      const title = `BS ${c.department.name}${c.section ? ` — Section ${c.section}` : ""}`;
      const g = byKey.get(title) ?? { title, students: [] };
      g.students.push({ roll: r.roll_no, name: r.full_name });
      byKey.set(title, g);
    }
    pendingGroups.push(...[...byKey.values()].sort((a, b) => a.title.localeCompare(b.title)));
  }
  const whatsappHeading = dept ? `BS ${depts.get(dept)!.name}` : "IHS";
  const emailList = inDept.filter((r) => r.info_submitted_at && r.email).map((r) => r.email).join(", ");

  return (
    <>
      <PageHeader
        title="Student data"
        description="Students fill in the form on the website’s home page. See who has submitted and who hasn’t."
        actions={
          <>
            {pending > 0 && <WhatsAppPendingButton groups={pendingGroups} heading={whatsappHeading} />}
            {pending > 0 && <CopyListButton text={pendingList} label="Copy pending list" />}
            {emailList && <CopyListButton text={emailList} label="Copy emails" />}
            <ExcelLink label="Excel — all students" />
          </>
        }
      />

      <div className="mb-5">
        <ShareLink />
      </div>

      <div className="mb-5 grid grid-cols-3 gap-3">
        <StatCard label="Students" value={inDept.length} icon={<UsersIcon />} />
        <StatCard label="Submitted" value={done} tone="success" icon={<CheckCircle2Icon />} hint={inDept.length ? `${Math.round((100 * done) / inDept.length)}%` : undefined} />
        <StatCard label="Pending" value={pending} tone={pending ? "danger" : "default"} icon={<ClockIcon />} />
      </div>

      {deptList.length > 1 && (
        <div className="mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {deptList.map((d) => {
            const p = d.total ? Math.round((100 * d.done) / d.total) : 0;
            const active = dept === d.code;
            return (
              <div key={d.code} className="relative">
              <Link
                href={href({ dept: active ? null : d.code })}
                className={cn("surface lift block rounded-2xl p-3 pr-12 transition-shadow", active && "ring-2 ring-primary")}
              >
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2 font-medium">
                    <span className={cn("rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold", deptTheme(d.code).soft)}>{d.code}</span>
                    <span className="truncate">{d.name}</span>
                  </span>
                  <span className="tabular shrink-0 text-xs text-muted-foreground">
                    {d.done}/{d.total}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className={cn("h-full rounded-full", p === 100 ? "bg-success" : "bg-primary")} style={{ width: `${p}%` }} />
                </div>
              </Link>
              <ExcelLink dept={d.code} size="icon-sm" variant="ghost" label={`Excel — ${d.name}`} className="absolute top-1/2 right-2 -translate-y-1/2" />
              </div>
            );
          })}
        </div>
      )}

      {dept && (
        <div className="surface mb-4 flex flex-wrap items-center gap-2 rounded-2xl p-3">
          <span className="mr-1 text-sm font-medium">{depts.get(dept)!.name}:</span>
          <ExcelLink dept={dept} size="sm" label={sectionsOf(dept).length > 1 ? "Excel — whole department" : "Download Excel"} />
          {sectionsOf(dept).length > 1 &&
            sectionsOf(dept).map((s) => <ExcelLink key={s} dept={dept} section={s} size="sm" label={`Section ${s}`} />)}
          {sectionsOf(dept).length > 1 &&
            sectionsOf(dept).map((s) => {
              const groups = pendingGroups.filter((g) => g.title.endsWith(`Section ${s}`));
              return groups.length ? (
                <WhatsAppPendingButton key={`wa-${s}`} size="sm" groups={groups} heading={groups[0]!.title} label={`WhatsApp Section ${s}`} />
              ) : null;
            })}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {(
          [
            ["all", `All (${inDept.length})`],
            ["pending", `Pending (${pending})`],
            ["submitted", `Submitted (${done})`],
            ...(toCheck ? ([["check", `⚠ Not on class list (${toCheck})`]] as const) : []),
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={href({ show: key })}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              show === key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        ))}
        {dept && (
          <Link href={href({ dept: null })} className="ml-auto text-xs font-medium text-muted-foreground hover:text-foreground">
            Show all departments
          </Link>
        )}
      </div>

      {visible.length ? (
        <>
        {/* Phones: one card per student */}
        <ul className="space-y-2 md:hidden">
          {visible.map((r) => {
            const c = classById.get(r.class_id)!;
            return (
              <li key={r.id} className="surface rounded-2xl p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-muted-foreground">{r.roll_no}</div>
                    <Link href={`/dashboard/students/${r.id}`} className="block truncate font-semibold">
                      {r.full_name}
                    </Link>
                    <div className="truncate text-xs text-muted-foreground">
                      {r.father_name ? `s/o ${r.father_name} · ` : ""}
                      {shortClassName(c)}
                    </div>
                    {addedByForm(r) && (
                      <span className="mt-1 inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700" title="Created by the form — probably a wrong roll number. Fix it with Edit or delete it.">
                        ⚠ Not on class list
                      </span>
                    )}
                  </div>
                  {r.info_submitted_at ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-xs font-semibold text-success">
                      <CheckCircle2Icon className="size-3" /> Submitted
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                      <ClockIcon className="size-3" /> Pending
                    </span>
                  )}
                </div>
                {(r.email || r.phone) && (
                  <div className="mt-2 space-y-0.5 text-xs">
                    {r.email && <div className="truncate">{r.email}</div>}
                    {r.phone && <div className="font-mono text-muted-foreground">{r.phone}</div>}
                  </div>
                )}
                <div className="mt-2 flex justify-end gap-1 border-t pt-2">
                  <EditStudentDialog student={r} />
                  <RemoveStudentButton studentId={r.id} name={r.full_name} roll={r.roll_no} submitted={!!r.info_submitted_at} />
                </div>
              </li>
            );
          })}
        </ul>
        <div className="surface hidden overflow-x-auto rounded-2xl md:block">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">Roll no</th>
                <th className="px-3 py-2.5 font-medium">Name</th>
                <th className="px-3 py-2.5 font-medium">Email</th>
                <th className="px-3 py-2.5 font-medium">Mobile</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {visible.map((r) => {
                const c = classById.get(r.class_id)!;
                return (
                  <tr key={r.id} className="align-top">
                    <td className="px-3 py-2.5 font-mono text-xs font-semibold whitespace-nowrap">{r.roll_no}</td>
                    <td className="px-3 py-2.5">
                      <Link href={`/dashboard/students/${r.id}`} className="font-medium hover:underline">
                        {r.full_name}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {r.father_name ? `s/o ${r.father_name} · ` : ""}
                        {shortClassName(c)}
                      </div>
                      {addedByForm(r) && (
                      <span className="mt-1 inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700" title="Created by the form — probably a wrong roll number. Fix it with Edit or delete it.">
                        ⚠ Not on class list
                      </span>
                    )}
                    </td>
                    <td className="px-3 py-2.5 break-all">{r.email ?? <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap">{r.phone ?? <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {r.info_submitted_at ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-xs font-semibold text-success">
                          <CheckCircle2Icon className="size-3" /> {fmtDate(r.info_submitted_at)}, {fmtTime(r.info_submitted_at)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                          <ClockIcon className="size-3" /> Pending
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <EditStudentDialog student={r} />
                      <RemoveStudentButton studentId={r.id} name={r.full_name} roll={r.roll_no} submitted={!!r.info_submitted_at} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      ) : (
        <EmptyState
          icon={<ClipboardListIcon />}
          title={show === "pending" ? "Everyone has submitted 🎉" : show === "submitted" ? "No submissions yet" : "No students yet"}
          description={show === "submitted" ? "Share the form link with your students." : "Students appear here once they are imported or fill in the form."}
        />
      )}
    </>
  );
}
