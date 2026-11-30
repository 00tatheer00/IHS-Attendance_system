"use client";
import { useState } from "react";
import { CheckCircle2Icon, ClockIcon, SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";

export function StatusList({ rows, initialQuery = "" }: { rows: { roll: string; name: string; done: boolean }[]; initialQuery?: string }) {
  const [q, setQ] = useState(initialQuery);
  const query = q.trim().toLowerCase();
  const shown = query ? rows.filter((r) => r.roll.toLowerCase().includes(query) || r.name.toLowerCase().includes(query)) : rows;
  const done = rows.filter((r) => r.done).length;

  return (
    <div className="space-y-3">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your roll number or name" className="h-11 pl-9" />
      </div>
      <p className="px-1 text-xs text-muted-foreground">
        {done} of {rows.length} submitted
      </p>
      <ul className="surface divide-y overflow-hidden rounded-2xl">
        {shown.map((r) => (
          <li key={r.roll} className="flex items-center gap-3 px-4 py-2.5">
            <span className="w-24 shrink-0 font-mono text-xs font-semibold">{r.roll}</span>
            <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
            {r.done ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-xs font-semibold text-success">
                <CheckCircle2Icon className="size-3" /> Received
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                <ClockIcon className="size-3" /> Pending
              </span>
            )}
          </li>
        ))}
        {!shown.length && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No student found. If you’re not on the list, fill in the form.</li>}
      </ul>
    </div>
  );
}
