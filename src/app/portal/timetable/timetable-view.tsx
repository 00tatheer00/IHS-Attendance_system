"use client";
import { useState } from "react";
import { CalendarDaysIcon, ClockIcon, MapPinIcon } from "lucide-react";
import {
  TIMETABLE_COLUMNS,
  TIMETABLE_DAYS,
  TIMETABLE_META,
  TIMETABLE_SLOTS,
  timetableForStudent,
} from "@/config/timetable";
import { deptTheme } from "@/lib/dept-theme";
import { cn } from "@/lib/utils";

export function TimetableView({
  deptCode,
  deptName,
  section,
  todayDay,
}: {
  deptCode: string;
  deptName: string;
  section: string | null;
  todayDay: number;
}) {
  const [tab, setTab] = useState<"mine" | "all">("mine");
  const mySlots = timetableForStudent(deptCode, section);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-muted p-1">
          <button
            type="button"
            onClick={() => setTab("mine")}
            className={cn(
              "h-8 rounded-lg px-3 text-xs font-semibold transition-colors",
              tab === "mine" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            My class ({deptCode}{section ? `-${section}` : ""})
          </button>
          <button
            type="button"
            onClick={() => setTab("all")}
            className={cn(
              "h-8 rounded-lg px-3 text-xs font-semibold transition-colors",
              tab === "all" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            Full timetable
          </button>
        </div>
        <span className="text-[11px] font-medium text-muted-foreground">{TIMETABLE_META.teachers}</span>
      </div>

      {tab === "mine" ? (
        mySlots.length === 0 ? (
          <div className="surface rounded-2xl p-6 text-center text-sm text-muted-foreground">
            No classes scheduled for BS {deptName}
            {section ? ` (Section ${section})` : ""} in the {TIMETABLE_META.teachers} timetable. Switch to{" "}
            <button type="button" onClick={() => setTab("all")} className="font-semibold text-brand underline">
              Full timetable
            </button>{" "}
            to view all slots.
          </div>
        ) : (
          <div className="space-y-3">
            {TIMETABLE_DAYS.map((d) => {
              const slots = mySlots.filter((s) => s.day === d.day);
              if (!slots.length) return null;
              const isToday = todayDay === d.day;
              return (
                <section key={d.day} className={cn("surface rounded-2xl p-4", isToday && "ring-2 ring-brand/40")}>
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CalendarDaysIcon className="size-4 text-brand" />
                      <h2 className="font-semibold">{d.full}</h2>
                    </div>
                    {isToday && <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand">Today</span>}
                  </div>
                  <div className="space-y-2">
                    {slots.map((s) => {
                      const theme = deptTheme(s.dept);
                      return (
                        <div key={s.id} className="flex items-center justify-between gap-3 rounded-xl border bg-background/70 px-3.5 py-2.5">
                          <div className="min-w-0">
                            <div className="font-medium text-foreground">{s.title}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <ClockIcon className="size-3.5" /> {s.timeLabel}
                              </span>
                              {s.room && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPinIcon className="size-3.5" /> {s.room}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className={cn("shrink-0 rounded-lg px-2 py-1 font-mono text-xs font-semibold", theme.soft)}>
                            {s.dept}
                            {s.section ? `-${s.section}` : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )
      ) : (
        <div className="surface overflow-x-auto rounded-2xl">
          <table className="w-full min-w-[680px] border-collapse text-xs">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-muted-foreground">
                <th className="px-3 py-2.5 font-semibold">Day</th>
                {TIMETABLE_COLUMNS.map((col) => (
                  <th key={col} className="px-3 py-2.5 font-semibold whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {TIMETABLE_DAYS.map((d) => {
                const isToday = todayDay === d.day;
                return (
                  <tr key={d.day} className={isToday ? "bg-brand-soft/30" : undefined}>
                    <td className="px-3 py-3 font-semibold whitespace-nowrap">
                      {d.short}
                      {isToday && <span className="ml-1.5 inline-block size-1.5 rounded-full bg-brand align-middle" title="Today" />}
                    </td>
                    {TIMETABLE_COLUMNS.map((_, colIdx) => {
                      const slot = TIMETABLE_SLOTS.find((s) => s.day === d.day && s.col === colIdx);
                      if (!slot) {
                        return (
                          <td key={colIdx} className="px-3 py-3 text-muted-foreground/50">
                            —
                          </td>
                        );
                      }
                      const theme = deptTheme(slot.dept);
                      const mine = slot.dept === deptCode && (!slot.section || !section || slot.section === section);
                      return (
                        <td key={colIdx} className="px-2.5 py-2.5 align-top">
                          <div className={cn("rounded-lg px-2 py-1.5", theme.soft, mine && "ring-2 ring-brand/50")}>
                            <div className="font-semibold leading-snug">{slot.title}</div>
                            <div className="mt-0.5 text-[11px] opacity-80">
                              {slot.room ? slot.room : slot.timeLabel}
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="border-t px-3 py-2 text-[11px] text-muted-foreground">
            — No class scheduled · Highlighted cells belong to your class ({deptCode}
            {section ? `-${section}` : ""}).
          </div>
        </div>
      )}
    </div>
  );
}
