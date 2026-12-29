import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

/** Serves a private fee slip image to the owning student or an admin. */
export async function GET(_: NextRequest, context: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: fee } = await admin
    .from("student_fees")
    .select("id, student_id, slip_path")
    .eq("id", id)
    .maybeSingle();

  if (!fee || !fee.slip_path) return NextResponse.json({ error: "Slip not found" }, { status: 404 });

  if (viewer.profile.role !== "admin") {
    if (viewer.profile.role !== "student") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    const { data: stu } = await admin.from("students").select("id").eq("user_id", viewer.userId).maybeSingle();
    if (!stu || stu.id !== fee.student_id) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }

  const { data: blob, error } = await admin.storage.from("fee-slips").download(fee.slip_path as string);
  if (error || !blob) return NextResponse.json({ error: "Could not load image" }, { status: 404 });

  const bytes = new Uint8Array(await blob.arrayBuffer());
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": blob.type || "image/jpeg",
      "Cache-Control": "private, max-age=60",
    },
  });
}
