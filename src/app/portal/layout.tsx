import { redirect } from "next/navigation";
import { studentFormOpen } from "@/config/institute";
import { requireStudent } from "@/lib/auth";
import { PortalNav, PortalHeader } from "./portal-nav";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  if (studentFormOpen()) redirect("/"); // the student portal opens once the student form has closed
  const { profile } = await requireStudent();
  return (
    <div className="min-h-dvh">
      <PortalHeader name={profile.full_name} />
      <main className="mx-auto w-full max-w-lg px-4 pt-4 pb-28">{children}</main>
      <PortalNav />
    </div>
  );
}
