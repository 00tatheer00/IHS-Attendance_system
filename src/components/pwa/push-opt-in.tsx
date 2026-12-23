"use client";
import { useEffect, useState } from "react";
import { BellIcon, BellOffIcon, BellRingIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** Allows students to opt in to mobile push notifications for classes and attendance. */
export function PushOptIn() {
  const [status, setStatus] = useState<"loading" | "unsupported" | "ios-install" | "off" | "on" | "denied">("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function check() {
      if (!VAPID_PUBLIC || typeof window === "undefined") {
        if (active) setStatus("unsupported");
        return;
      }
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        Boolean((navigator as unknown as { standalone?: boolean }).standalone);
      if (isIos && !standalone) {
        if (active) setStatus("ios-install");
        return;
      }
      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        if (active) setStatus("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (active) setStatus("denied");
        return;
      }
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (active) setStatus(sub ? "on" : "off");
      } catch {
        if (active) setStatus("off");
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, []);

  if (status === "loading" || status === "unsupported") return null;

  async function enable() {
    if (!VAPID_PUBLIC) return;
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setStatus(perm === "denied" ? "denied" : "off");
        toast.error("Please allow notifications in your browser settings.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC),
        }));
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!res.ok) throw new Error("Could not save notification subscription.");
      setStatus("on");
      toast.success("Mobile notifications enabled");
    } catch (e) {
      toast.error((e as Error).message || "Could not enable notifications.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setStatus("off");
      toast.success("Notifications turned off");
    } catch {
      toast.error("Could not turn off notifications.");
    } finally {
      setBusy(false);
    }
  }

  if (status === "ios-install") {
    return (
      <div className="surface flex items-center gap-3 rounded-2xl p-4 text-sm">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <BellIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">Mobile notifications</div>
          <div className="text-xs text-muted-foreground">On iPhone, tap Share → Add to Home Screen first, then enable notifications.</div>
        </div>
      </div>
    );
  }

  if (status === "denied") {
    return (
      <div className="surface flex items-center gap-3 rounded-2xl p-4 text-sm">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <BellOffIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">Notifications blocked</div>
          <div className="text-xs text-muted-foreground">Allow notifications in browser site settings to get class and attendance alerts.</div>
        </div>
      </div>
    );
  }

  if (status === "on") {
    return (
      <div className="surface flex items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <BellRingIcon className="size-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-medium">Mobile notifications on</div>
            <div className="truncate text-xs text-muted-foreground">Class reminders &amp; Present/Absent alerts enabled</div>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={disable} disabled={busy}>
          {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : "Turn off"}
        </Button>
      </div>
    );
  }

  return (
    <div className="surface flex items-center justify-between gap-3 rounded-2xl p-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <BellIcon className="size-5" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-medium">Get mobile notifications</div>
          <div className="truncate text-xs text-muted-foreground">Class alerts &amp; Present/Absent updates</div>
        </div>
      </div>
      <Button size="sm" onClick={enable} disabled={busy}>
        {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : "Enable"}
      </Button>
    </div>
  );
}
