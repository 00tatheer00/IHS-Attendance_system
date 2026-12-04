"use client";
import { useEffect } from "react";
import Link from "next/link";
import { RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalSegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[70dvh] items-center justify-center px-4 py-10">
      <div className="surface w-full max-w-sm rounded-3xl p-6 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <TriangleAlertIcon className="size-6" />
        </div>
        <h1 className="mt-4 text-lg font-semibold">Couldn’t load this page</h1>
        <p className="mt-1 text-sm text-muted-foreground">Please check your internet connection and try again.</p>
        <div className="mt-5 flex flex-col gap-2">
          <Button onClick={() => retry()} className="h-11 rounded-xl">
            <RefreshCwIcon /> Try again
          </Button>
          <Button variant="outline" onClick={() => window.location.reload()} className="h-11 rounded-xl">
            Reload page
          </Button>
          <Link href="/" className="mt-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            Go to home page
          </Link>
        </div>
      </div>
    </main>
  );
}
