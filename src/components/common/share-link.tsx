"use client";
import { useState } from "react";
import { CheckIcon, CopyIcon, Share2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBrowserValue } from "@/lib/use-browser";
import { PUBLIC_PORTAL } from "@/config/institute";

/** Shows the public student-portal link with copy / share buttons. */
export function ShareLink() {
  const url = useBrowserValue(() => window.location.origin, "");
  const [copied, setCopied] = useState(false);
  if (!url) return null;
  return (
    <div className="flex flex-col gap-3 surface rounded-2xl p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{PUBLIC_PORTAL.enabled ? "Student portal link" : "Student form link"}</div>
        <div className="text-sm text-muted-foreground">
          {PUBLIC_PORTAL.enabled
            ? "Share in your class WhatsApp group. Students search their name — no login."
            : "Share in your class WhatsApp group. Each student fills in their details once."}
        </div>
        <div className="mt-1 truncate font-mono text-xs text-brand">{url}</div>
      </div>
      <div className="flex gap-2">
        <Button
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <CheckIcon /> : <CopyIcon />} {copied ? "Copied" : "Copy"}
        </Button>
        {"share" in navigator && (
          <Button variant="outline" onClick={() => navigator.share({ title: "IHS Attendance System by Tatheer", text: PUBLIC_PORTAL.enabled ? "📊 Check your IHS attendance & download your ID card (no login):" : "📝 IHS student information form — fill in your details (takes 2 minutes):", url }).catch(() => {})}>
            <Share2Icon /> Share
          </Button>
        )}
      </div>
    </div>
  );
}
