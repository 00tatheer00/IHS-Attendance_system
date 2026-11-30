import { FileSpreadsheetIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Download link for the student-data Excel export (all / a department / a section). */
export function ExcelLink({
  dept,
  section,
  label = "Download Excel",
  size = "default",
  variant = "outline",
  className,
}: {
  dept?: string | null;
  section?: string | null;
  label?: string;
  size?: "default" | "sm" | "icon-sm";
  variant?: "outline" | "ghost" | "default";
  className?: string;
}) {
  const q = new URLSearchParams();
  if (dept) q.set("dept", dept);
  if (dept && section) q.set("section", section);
  const href = `/api/student-data/export${q.size ? `?${q}` : ""}`;
  return (
    <Button
      nativeButton={false}
      variant={variant}
      size={size}
      className={cn(size === "icon-sm" ? "" : "text-emerald-700 hover:text-emerald-800", className)}
      render={<a href={href} download title={label} aria-label={label} />}
    >
      <FileSpreadsheetIcon className="text-emerald-600" />
      {size !== "icon-sm" && label}
    </Button>
  );
}
