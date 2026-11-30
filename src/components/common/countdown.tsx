"use client";
import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AlarmClockIcon, LockIcon } from "lucide-react";
import { STUDENT_FORM_DEADLINE } from "@/config/institute";
import { cn } from "@/lib/utils";

// One shared 1-second clock
const subscribe = (cb: () => void) => {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
};
const nowSecond = () => Math.floor(Date.now() / 1000);
const END = STUDENT_FORM_DEADLINE ? Math.floor(Date.parse(STUDENT_FORM_DEADLINE) / 1000) : null;

const deadlineLabel = STUDENT_FORM_DEADLINE
  ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(
      new Date(STUDENT_FORM_DEADLINE),
    )
  : "";

function Unit({ value, label, tone }: { value: number | null; label: string; tone: "normal" | "urgent" | "closed" }) {
  const text = value === null ? "--" : String(value).padStart(2, "0");
  return (
    <div className="flex flex-col items-center py-1">
      <div
        className={cn(
          "tabular h-10 overflow-hidden text-[34px] leading-10 font-bold tracking-tight sm:h-12 sm:text-[42px] sm:leading-[48px]",
          tone === "urgent" ? "text-rose-600" : tone === "closed" ? "text-muted-foreground/50" : "text-foreground",
        )}
      >
        {/* key changes every tick → the new digits drop in */}
        <span key={text} className="anim-tick">
          {text}
        </span>
      </div>
      <span className="mt-0.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{label}</span>
    </div>
  );
}

/** Live "form closes in" countdown card. Refreshes the page when time is up. */
export function FormCountdown({ className }: { className?: string }) {
  const router = useRouter();
  const now = useSyncExternalStore(subscribe, nowSecond, () => null);
  const left = END !== null && now !== null ? Math.max(0, END - now) : null;

  useEffect(() => {
    if (left === 0) router.refresh();
  }, [left, router]);

  if (END === null) return null;
  const tone = left === 0 ? "closed" : left !== null && left < 3600 ? "urgent" : "normal";
  const part = (fn: (s: number) => number) => (left === null ? null : fn(left));
  const days = part((s) => Math.floor(s / 86400));
  const units = [
    ...(days ? [{ label: days === 1 ? "Day" : "Days", value: days }] : []),
    { label: "Hours", value: part((s) => Math.floor((s % 86400) / 3600)) },
    { label: "Minutes", value: part((s) => Math.floor((s % 3600) / 60)) },
    { label: "Seconds", value: part((s) => s % 60) },
  ];

  return (
    <div
      className={cn(
        "surface overflow-hidden rounded-3xl",
        tone === "urgent" && "animate-pulse-slow border-rose-200",
        className,
      )}
      role="timer"
      aria-label={`Form closes ${deadlineLabel}`}
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
            tone === "urgent" ? "bg-rose-50 text-rose-700" : tone === "closed" ? "bg-muted text-muted-foreground" : "bg-amber-50 text-amber-700",
          )}
        >
          {tone === "closed" ? <LockIcon className="size-3.5" /> : <AlarmClockIcon className={cn("size-3.5", tone === "urgent" && "animate-[wiggle_1s_ease-in-out_infinite]")} />}
          {tone === "closed" ? "Form closed" : tone === "urgent" ? "Closing soon" : "Form closes in"}
        </span>
        <span className="truncate text-xs font-medium text-muted-foreground">{deadlineLabel}</span>
      </div>
      <div className={cn("grid divide-x px-2 pt-2 pb-3", units.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
        {units.map((u) => (
          <Unit key={u.label} value={u.value} label={u.label} tone={tone} />
        ))}
      </div>
    </div>
  );
}

/** true once the deadline has passed (checked every second in the browser). */
export function useFormClosed() {
  const now = useSyncExternalStore(subscribe, nowSecond, () => null);
  if (END === null || now === null) return false;
  return now >= END;
}
