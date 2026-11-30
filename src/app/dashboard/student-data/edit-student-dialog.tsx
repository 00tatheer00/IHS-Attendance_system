"use client";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, PencilIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/common/native-select";
import { updateStudentDetails, type EditInfoState } from "@/features/student-info/actions";
import { cn } from "@/lib/utils";

export interface EditableStudent {
  id: string;
  roll_no: string;
  full_name: string;
  father_name: string | null;
  gender: string | null;
  cnic: string | null;
  phone: string | null;
  email: string | null;
}

function Field({ id, label, error, className, children }: { id: string; label: string; error?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="anim-fade-up text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

/** Staff: correct a student's form details (roll number change moves them to the right class). */
export function EditStudentDialog({ student }: { student: EditableStudent }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<(EditInfoState & { values?: Record<string, string> }) | undefined, FormData>(async (prev, fd) => {
    const res = await updateStudentDetails(student.id, prev, fd);
    if (res?.ok) {
      toast.success(`${String(fd.get("full_name"))} — ${res.ok}`);
      setOpen(false);
      router.refresh();
      return res;
    }
    if (res?.error && !res.field) toast.error(res.error);
    // Keep what was typed: React resets the form after the action
    return { ...res, values: Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)])) };
  }, undefined);
  const err = (f: string) => (state?.field === f ? state.error : undefined);
  const val = (f: string, fallback: string | null) => state?.values?.[f] ?? fallback ?? "";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="sm" className="text-xs" title={`Edit ${student.full_name}`} />}>
        <PencilIcon /> Edit
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit student</DialogTitle>
          <DialogDescription>Fix anything the student typed wrong. Changing the roll number moves them to that department and section.</DialogDescription>
        </DialogHeader>
        <form key={JSON.stringify(state?.values ?? {})} id={`edit-${student.id}`} action={action} className="grid gap-4 sm:grid-cols-2">
          <Field id={`roll-${student.id}`} label="Roll number" error={err("roll_no")} className="sm:col-span-2">
            <Input
              id={`roll-${student.id}`}
              name="roll_no"
              defaultValue={val("roll_no", student.roll_no)}
              autoCapitalize="characters"
              className="h-11 font-mono uppercase"
              aria-invalid={!!err("roll_no")}
              required
            />
          </Field>
          <Field id={`name-${student.id}`} label="Full name" error={err("full_name")}>
            <Input id={`name-${student.id}`} name="full_name" defaultValue={val("full_name", student.full_name)} className="h-11" aria-invalid={!!err("full_name")} required />
          </Field>
          <Field id={`father-${student.id}`} label="Father’s name" error={err("father_name")}>
            <Input id={`father-${student.id}`} name="father_name" defaultValue={val("father_name", student.father_name)} className="h-11" />
          </Field>
          <Field id={`gender-${student.id}`} label="Gender" error={err("gender")}>
            <NativeSelect id={`gender-${student.id}`} name="gender" defaultValue={val("gender", student.gender)} className="[&_select]:h-11">
              <option value="">—</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </NativeSelect>
          </Field>
          <Field id={`cnic-${student.id}`} label="CNIC / B-Form" error={err("cnic")}>
            <Input id={`cnic-${student.id}`} name="cnic" defaultValue={val("cnic", student.cnic)} inputMode="numeric" className="h-11 font-mono" aria-invalid={!!err("cnic")} />
          </Field>
          <Field id={`phone-${student.id}`} label="Mobile" error={err("phone")}>
            <Input id={`phone-${student.id}`} name="phone" defaultValue={val("phone", student.phone)} type="tel" inputMode="tel" className="h-11 font-mono" aria-invalid={!!err("phone")} />
          </Field>
          <Field id={`email-${student.id}`} label="Email" error={err("email")}>
            <Input id={`email-${student.id}`} name="email" defaultValue={val("email", student.email)} type="email" inputMode="email" autoCapitalize="none" className="h-11" aria-invalid={!!err("email")} />
          </Field>
        </form>
        <DialogFooter>
          <Button type="submit" form={`edit-${student.id}`} disabled={pending} className="h-11">
            {pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
