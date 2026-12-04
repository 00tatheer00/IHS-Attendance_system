"use client";
import { useEffect, useRef, useState } from "react";
import { DownloadIcon, FileDownIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { CardAssets, CardStudent } from "./card-pdf";
import { drawCardCanvas } from "./card-canvas";
import { cardFileName, downloadBlob, loadCardAssets } from "./card-client";

const CARD_RATIO = "54 / 85.6";

/**
 * Shows a student's ID card (front + back) instantaneously using direct Canvas
 * rendering (zero PDF.js / 1.27 MB worker downloads), and generates vector PDF
 * or 600 DPI PNG downloads in milliseconds.
 */
export function IdCardViewer({ student, className }: { student: CardStudent; className?: string }) {
  const front = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const assetsRef = useRef<CardAssets | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<"pdf" | "png" | null>(null);

  useEffect(() => {
    let alive = true;
    const scale = (window.devicePixelRatio || 1) * 7.5;

    // 1) Draw card layout + QR code immediately (0ms, zero network wait)
    void Promise.all([
      front.current ? drawCardCanvas(front.current, student, 1, scale) : Promise.resolve(),
      back.current ? drawCardCanvas(back.current, student, 2, scale) : Promise.resolve(),
    ]).then(() => {
      if (alive) setReady(true);
    });

    // 2) Load crest logo + single avatar/photo in parallel and repaint front cleanly
    void loadCardAssets([student]).then(async (assets) => {
      if (!alive) return;
      assetsRef.current = assets;
      if (front.current) await drawCardCanvas(front.current, student, 1, scale, assets);
    });

    return () => {
      alive = false;
    };
  }, [student]);

  async function ensureAssets() {
    if (assetsRef.current) return assetsRef.current;
    const assets = await loadCardAssets([student]);
    assetsRef.current = assets;
    return assets;
  }

  async function downloadPdf() {
    setBusy("pdf");
    try {
      const [{ buildCardPdf }, assets] = await Promise.all([import("./card-pdf"), ensureAssets()]);
      const blob = buildCardPdf(student, assets).output("blob");
      downloadBlob(blob, `${cardFileName(student)}.pdf`);
      toast.success("ID card downloaded", { description: "Page 1 is the front, page 2 the back." });
    } catch {
      toast.error("Could not create the PDF.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadPng(page: 1 | 2) {
    setBusy("png");
    try {
      const assets = page === 1 ? await ensureAssets() : null;
      const canvas = document.createElement("canvas");
      await drawCardCanvas(canvas, student, page, 600 / 25.4, assets); // 600 dpi
      const blob = await new Promise<Blob>((res, rej) =>
        canvas.toBlob((b) => (b ? res(b) : rej(new Error("Canvas export failed"))), "image/png"),
      );
      downloadBlob(blob, `${cardFileName(student)}-${page === 1 ? "front" : "back"}.png`);
      toast.success(`${page === 1 ? "Front" : "Back"} image downloaded`);
    } catch {
      toast.error("Could not create the image.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={cn("flex flex-col items-center gap-4", className)}>
      <div className="grid w-full max-w-md grid-cols-2 gap-3">
        {[
          [front, "Front"],
          [back, "Back"],
        ].map(([ref, label]) => (
          <figure key={label as string} className="space-y-1.5">
            <div className="relative overflow-hidden rounded-xl bg-muted shadow-[0_8px_30px_-12px_rgba(30,20,90,.35)] ring-1 ring-black/5" style={{ aspectRatio: CARD_RATIO }}>
              <canvas ref={ref as React.RefObject<HTMLCanvasElement>} className={cn("size-full transition-opacity duration-200", ready ? "opacity-100" : "opacity-0")} />
              {!ready && <Loader2Icon className="absolute inset-0 m-auto size-6 animate-spin text-muted-foreground" />}
            </div>
            <figcaption className="text-center text-xs text-muted-foreground">{label as string}</figcaption>
          </figure>
        ))}
      </div>
      <div className="flex gap-2">
        <Button onClick={downloadPdf} disabled={!ready || busy !== null} className="h-10">
          {busy === "pdf" ? <Loader2Icon className="animate-spin" /> : <FileDownIcon />} Download PDF
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" className="h-10" disabled={!ready || busy !== null} />}>
            {busy === "png" ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />} Image
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onClick={() => downloadPng(1)}>Front (PNG)</DropdownMenuItem>
            <DropdownMenuItem onClick={() => downloadPng(2)}>Back (PNG)</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <p className="text-center text-xs text-muted-foreground">PDF: page 1 front, page 2 back · actual card size 54 × 86 mm</p>
    </div>
  );
}
