import { requireStudent } from "@/lib/auth";
import { PortalNav, PortalHeader } from "./portal-nav";
import { SessionGuard } from "./session-guard";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { userId, profile, accessToken } = await requireStudent();
  return (
    <div className="min-h-dvh">
      <PortalHeader name={profile.full_name} />
      <SessionGuard userId={userId} sessionId={profile.active_session_id ?? null} accessToken={accessToken} />
      <main className="mx-auto w-full max-w-lg px-4 pt-4 pb-28">{children}</main>
      <PortalNav />
    </div>
  );
}
