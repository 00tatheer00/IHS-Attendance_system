"use client";
import { useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClockIcon, CalendarDaysIcon, ContactRoundIcon, FileTextIcon, HomeIcon, KeyRoundIcon, Loader2Icon, LogOutIcon, ReceiptIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BrandMark } from "@/components/brand/brand";
import { signOut } from "@/features/auth/actions";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/portal", label: "Home", icon: HomeIcon },
  { href: "/portal/history", label: "History", icon: CalendarDaysIcon },
  { href: "/portal/timetable", label: "Timetable", icon: CalendarClockIcon },
  { href: "/portal/roll-slip", label: "Fees", icon: ReceiptIcon },
  { href: "/portal/card", label: "ID Card", icon: ContactRoundIcon },
];

export function PortalHeader({ name }: { name: string }) {
  const [signingOut, startSignOut] = useTransition();
  const handleSignOut = () =>
    startSignOut(async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith("pages-")).map((k) => caches.delete(k))); // don't leave cached pages on shared phones
      } catch {}
      await signOut();
    });

  return (
    <header className="glass sticky top-0 z-30 border-b border-border/60 pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-lg items-center justify-between gap-2 px-4">
        <Link href="/portal" className="flex min-w-0 items-center gap-2.5">
          <BrandMark size={34} className="rounded-xl shadow-sm ring-1 ring-border" />
          <span className="min-w-0 leading-tight">
            <span className="text-gradient-brand block truncate text-[15px] font-bold">IHS Attendance</span>
            <span className="block truncate text-[11px] text-muted-foreground">Student portal</span>
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="pressable inline-flex h-9 items-center gap-1.5 rounded-full border border-border/80 bg-background/80 px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
          >
            {signingOut ? <Loader2Icon className="size-3.5 animate-spin" /> : <LogOutIcon className="size-3.5" />}
            Logout
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger className="flex size-9 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand" aria-label="Account">
              {initials(name)}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="truncate text-foreground">{name}</DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/portal/roll-slip" />}>
                <FileTextIcon /> Roll No Slip & Fees
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/portal/password" />}>
                <KeyRoundIcon /> Change password
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={handleSignOut} disabled={signingOut}>
                <LogOutIcon /> Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}

export function PortalNav() {
  const pathname = usePathname();
  return (
    <nav className="glass fixed inset-x-0 bottom-0 z-30 border-t border-border/60 pb-safe pt-1.5">
      <div className="mx-auto grid max-w-lg grid-cols-5 px-1">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/portal" ? pathname === href : pathname.startsWith(href);
          return (
            <Link key={href} href={href} prefetch={false} className="group flex flex-col items-center gap-0.5 py-1 active:scale-95">
              <span
                className={cn(
                  "flex h-8 w-12 items-center justify-center rounded-full transition-all duration-300 sm:w-14",
                  active ? "bg-indigo-100 text-indigo-700" : "text-muted-foreground",
                )}
              >
                <Icon className="size-5" />
              </span>
              <span className={cn("text-[11px] transition-colors", active ? "font-semibold text-indigo-700" : "font-medium text-muted-foreground")}>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
