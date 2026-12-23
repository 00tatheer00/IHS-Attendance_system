import { ExternalLinkIcon } from "lucide-react";
import { SITE } from "@/config/site";
import { cn } from "@/lib/utils";

type SocialName = (typeof SITE.socials)[number]["name"];

function SocialIcon({ name }: { name: SocialName }) {
  if (name === "Instagram") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden>
        <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
      </svg>
    );
  }
  if (name === "LinkedIn") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden>
        <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
        <rect width="4" height="12" x="2" y="9" />
        <circle cx="4" cy="4" r="2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden>
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

const STYLES: Record<SocialName, string> = {
  Instagram: "bg-rose-50 text-rose-700 hover:bg-rose-100",
  LinkedIn: "bg-sky-50 text-sky-700 hover:bg-sky-100",
  Facebook: "bg-indigo-50 text-indigo-700 hover:bg-indigo-100",
};

/** Compact follow card for the student portal and public pages. */
export function FollowAuthor({ className }: { className?: string }) {
  return (
    <section className={cn("surface rounded-2xl p-4", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold">Follow {SITE.author}</p>
          <p className="text-xs text-muted-foreground">Stay connected for updates &amp; announcements</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {SITE.socials.map((s) => (
            <a
              key={s.name}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "pressable inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors",
                STYLES[s.name],
              )}
            >
              <SocialIcon name={s.name} />
              {s.name}
              <ExternalLinkIcon className="size-3 opacity-60" />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
