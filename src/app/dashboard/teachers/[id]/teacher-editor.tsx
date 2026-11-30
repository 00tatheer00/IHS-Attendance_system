"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, SaveIcon, ShieldCheckIcon, ShieldOffIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { assignCourseTeacher, setTeacherRole, updateTeacherProfile } from "@/features/teachers/actions";
import { NativeSelect } from "@/components/common/native-select";
import { TeacherActions } from "../teacher-dialogs";

export function TeacherProfileForm({ teacherId, fullName, email, readOnly = false }: { teacherId: string; fullName: string; email: string; readOnly?: boolean }) {
  const router = useRouter();
  const [, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof updateTeacherProfile>>, fd: FormData) => {
    const res = await updateTeacherProfile(teacherId, prev, fd);
    if (res?.ok) {
      toast.success(res.ok);
      router.refresh();
    } else if (res?.error) toast.error(res.error);
    return res;
  }, undefined);

  return (
    <form action={action} className="space-y-4">
      <fieldset disabled={readOnly} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="full_name">Full name</Label>
        <Input id="full_name" name="full_name" defaultValue={fullName} className="h-11" required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email (used to sign in)</Label>
        <Input id="email" name="email" type="email" autoComplete="off" defaultValue={email} className="h-11" required />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
        Save changes
      </Button>
      </fieldset>
      {readOnly && <p className="text-xs text-muted-foreground">Only the system owner can change an administrator’s details.</p>}
    </form>
  );
}

export function TeacherAccountCard({
  teacherId,
  name,
  role,
  isSelf,
  canManage,
}: {
  teacherId: string;
  name: string;
  role: "admin" | "teacher" | null;
  isSelf: boolean;
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  if (!role) return <p className="text-sm text-muted-foreground">{name} has no login. Their courses and records are kept.</p>;

  const makeAdmin = role !== "admin";
  return (
    <div className="space-y-4">
      <div className="text-sm">
        Role: <span className="font-semibold">{role === "admin" ? "Administrator" : "Teacher"}</span>
        <p className="mt-1 text-muted-foreground">
          {role === "admin" ? "Sees and manages everything, including teachers." : "Sees only their own courses and departments."}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canManage && !isSelf && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await setTeacherRole(teacherId, makeAdmin ? "admin" : "teacher");
                if (r.error) return void toast.error(r.error);
                toast.success(makeAdmin ? `${name} is now an admin` : `${name} is now a teacher`);
                router.refresh();
              })
            }
          >
            {pending ? <Loader2Icon className="animate-spin" /> : makeAdmin ? <ShieldCheckIcon /> : <ShieldOffIcon />}
            {makeAdmin ? "Make admin" : "Remove admin"}
          </Button>
        )}
        {canManage && !isSelf && <TeacherActions teacherId={teacherId} name={name} inline />}
        {isSelf && <p className="text-sm text-muted-foreground">This is your own account.</p>}
        {!canManage && !isSelf && <p className="text-sm text-muted-foreground">Passwords, access and roles are managed by the system owner.</p>}
      </div>
    </div>
  );
}

export function AddCourseSelect({ teacherId, name, courses }: { teacherId: string; name: string; courses: { id: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [value, setValue] = useState("");
  return (
    <NativeSelect
      aria-label="Give a course"
      className="w-full sm:w-80"
      value={value}
      disabled={pending}
      onChange={(e) => {
        const id = e.target.value;
        if (!id) return;
        setValue(id);
        start(async () => {
          const r = await assignCourseTeacher(id, teacherId);
          setValue("");
          if (r.error) return void toast.error(r.error);
          toast.success(`Course given to ${name}`);
          router.refresh();
        });
      }}
    >
      <option value="">{pending ? "Assigning…" : "+ Give a course…"}</option>
      {courses.map((c) => (
        <option key={c.id} value={c.id}>
          {c.label}
        </option>
      ))}
    </NativeSelect>
  );
}
