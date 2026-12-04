import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon, BookOpenIcon, MailIcon, ShieldCheckIcon } from "lucide-react";
import { isOwner, requireStaff } from "@/lib/auth";
import { getOfferings } from "@/lib/queries";
import { shortClassName } from "@/lib/format";
import { deptTheme } from "@/lib/dept-theme";
import { cn } from "@/lib/utils";
import { CourseTeacherSelect } from "@/app/dashboard/courses/course-teacher-select";
import { AddCourseSelect, TeacherAccountCard, TeacherProfileForm } from "./teacher-editor";

export const metadata: Metadata = { title: "Teacher" };

export default async function TeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile, userId } = await requireStaff();
  if (profile.role !== "admin") redirect("/dashboard");

  const [{ data: teacher }, { data: teachers }, offerings, owner] = await Promise.all([
    supabase.from("teachers").select("id, full_name, email, user_id").eq("id", id).maybeSingle(),
    supabase.from("teachers").select("id, full_name").order("full_name"),
    getOfferings(supabase),
    isOwner(),
  ]);
  if (!teacher) notFound();

  const { data: login } = teacher.user_id
    ? await supabase.from("profiles").select("role").eq("id", teacher.user_id).maybeSingle()
    : { data: null };
  const role = (login?.role as "admin" | "teacher" | undefined) ?? null;
  const isSelf = teacher.user_id === userId;
  // Only the owner manages logins; an admin’s details can be edited by the owner or by that admin
  const canEditProfile = owner || isSelf || role !== "admin";

  const ownCourses = offerings.filter((o) => o.teacher.id === teacher.id);
  const allAccess = role === "admin" && ownCourses.length === 0;
  const courses = allAccess ? offerings : ownCourses;
  const others = allAccess ? [] : offerings.filter((o) => o.teacher.id !== teacher.id);
  const initials = teacher.full_name.split(" ").filter(Boolean).slice(0, 2).map((p: string) => p[0]).join("").toUpperCase();

  return (
    <>
      <Link href="/dashboard/teachers" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Teachers
      </Link>

      <div className="mb-6 flex items-center gap-4">
        <div className={cn("flex size-16 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white", role ? "bg-hero" : "bg-muted text-muted-foreground")}>
          {initials}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{teacher.full_name}</h1>
            {role === "admin" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                <ShieldCheckIcon className="size-3.5" /> Admin
              </span>
            )}
            {!role && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">No login</span>}
          </div>
          {teacher.email && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-sm text-muted-foreground">
              <MailIcon className="size-3.5" /> {teacher.email}
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="surface rounded-3xl p-5">
          <h2 className="mb-4 font-semibold">Profile</h2>
          <TeacherProfileForm teacherId={teacher.id} fullName={teacher.full_name} email={teacher.email ?? ""} readOnly={!canEditProfile} />
        </section>

        <section className="surface rounded-3xl p-5">
          <h2 className="mb-4 font-semibold">Account</h2>
          <TeacherAccountCard teacherId={teacher.id} name={teacher.full_name} role={role} isSelf={isSelf} canManage={owner} />
        </section>

        <section className="surface rounded-3xl p-5 lg:col-span-2">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-1.5 font-semibold">
                <BookOpenIcon className="size-4 text-muted-foreground" />{" "}
                {allAccess ? `All ${courses.length} courses · all departments (Admin)` : `${courses.length} course${courses.length === 1 ? "" : "s"}`}
              </h2>
              {allAccess && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Admin access — sees and manages all departments, courses, and student details without moving courses from their teachers.
                </p>
              )}
            </div>
            {owner && others.length > 0 && (
              <AddCourseSelect
                teacherId={teacher.id}
                name={teacher.full_name}
                courses={others.map((o) => ({ id: o.id, label: `${o.subject.code} · ${shortClassName(o.class)} — ${o.teacher.full_name}` }))}
              />
            )}
          </div>
          {courses.length ? (
            <ul className="divide-y">
              {courses.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn("shrink-0 rounded-lg px-2 py-1 text-xs font-semibold", deptTheme(o.class.department.code).soft)}>{o.subject.code}</span>
                    <span className="truncate text-sm">
                      {o.subject.name} · {shortClassName(o.class)}
                    </span>
                  </div>
                  {allAccess ? (
                    <span className="shrink-0 text-xs text-muted-foreground">Teacher: {o.teacher.full_name}</span>
                  ) : (
                    owner && (
                      <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                        Move to
                        <CourseTeacherSelect offeringId={o.id} teacherId={teacher.id} teachers={teachers ?? []} />
                      </div>
                    )
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{owner ? "No courses yet. Use “Give a course” to assign one." : "No courses — this person doesn’t teach any class."}</p>
          )}
        </section>
      </div>
    </>
  );
}
