"use client";
import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AlarmClockIcon } from "lucide-react";
import { STUDENT_FORM_DEADLINE } from "@/config/institute";
import { cn } from "@/lib/utils";

// One shared 1-second clock
const subscribe = (cb: () => void) => {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
};
const nowSecond = () => Math.floor(Date.now() / 1000);

const deadlineLabel = STUDENT_FORM_DEADLINE
  ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(
      new Date(STUDENT_FORM_DEADLINE),
    )
  : "";

function Unit({ value, label, urgent }: { value: number; label: string; urgent: boolean }) {
  const text = String(value).padStart(2, "0");
  return (
    <div className="flex flex-col items-center">
      <div
        className={cn(
          "tabular flex h-12 min-w-12 items-center justify-center overflow-hidden rounded-xl px-1.5 font-mono text-2xl font-bold shadow-inner ring-1 sm:h-14 sm:min-w-14 sm:text-3xl",
          urgent ? "bg-rose-500/25 text-white ring-rose-300/40" : "bg-white/12 text-white ring-white/20",
        )}
      >
        {/* key changes every tick → the digits drop in */}
        <span key={text} className="anim-tick">
          {text}
        </span>
      </div>
      <span className="mt-1 text-[10px] font-semibold tracking-wider text-white/70 uppercase">{label}</span>
    </div>
  );
}

/** Live "time left to fill in the form" countdown (for the dark hero). Refreshes the page when time is up. */
export function FormCountdown({ className }: { className?: string }) {
  const router = useRouter();
  const now = useSyncExternalStore(subscribe, nowSecond, () => null);
  const end = STUDENT_FORM_DEADLINE ? Math.floor(Date.parse(STUDENT_FORM_DEADLINE) / 1000) : null;
  const left = end !== null && now !== null ? Math.max(0, end - now) : null;

  useEffect(() => {
    if (left === 0) router.refresh();
  }, [left, router]);

  if (end === null) return null;
  const urgent = left !== null && left < 3600;
  const d = left === null ? 0 : Math.floor(left / 86400);
  const h = left === null ? 0 : Math.floor((left % 86400) / 3600);
  const m = left === null ? 0 : Math.floor((left % 3600) / 60);
  const s = left === null ? 0 : left % 60;

  return (
    <div className={cn("rounded-2xl bg-black/15 p-3 ring-1 ring-white/10", urgent && "animate-pulse-slow", className)}>
      <p className={cn("mb-2 flex items-center gap-1.5 text-xs font-semibold", urgent ? "text-rose-200" : "text-amber-200")}>
        <AlarmClockIcon className={cn("size-4", left !== null && left > 0 && "animate-[wiggle_1s_ease-in-out_infinite]")} />
        {left === 0 ? "Time is up — the form is closed" : urgent ? "Hurry! Less than an hour left" : "Time left to fill in the form"}
      </p>
      <div className="flex items-start gap-1.5 sm:gap-2" aria-live="off">
        {d > 0 && (
          <>
            <Unit value={d} label="days" urgent={urgent} />
            <span className="pt-2.5 text-xl font-bold text-white/50 sm:pt-3">:</span>
          </>
        )}
        <Unit value={h} label="hours" urgent={urgent} />
        <span className="pt-2.5 text-xl font-bold text-white/50 sm:pt-3">:</span>
        <Unit value={m} label="min" urgent={urgent} />
        <span className="pt-2.5 text-xl font-bold text-white/50 sm:pt-3">:</span>
        <Unit value={s} label="sec" urgent={urgent} />
      </div>
      <p className="mt-2 text-[11px] text-white/70">Closes {deadlineLabel}</p>
    </div>
  );
}

/** true once the deadline has passed (checked every second in the browser). */
export function useFormClosed() {
  const now = useSyncExternalStore(subscribe, nowSecond, () => null);
  if (!STUDENT_FORM_DEADLINE || now === null) return false;
  return now >= Math.floor(Date.parse(STUDENT_FORM_DEADLINE) / 1000);
}
