import type { Metadata } from "next";
import { getPortalStudent } from "@/lib/portal";
import { nowInPK, TIMETABLE_META } from "@/config/timetable";
import { TimetableView } from "./timetable-view";

export const metadata: Metadata = { title: "Timetable" };

export default async function PortalTimetable() {
  const { student } = await getPortalStudent();
  const { day } = nowInPK();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{TIMETABLE_META.title}</h1>
        <p className="text-sm text-muted-foreground">{TIMETABLE_META.subtitle}</p>
      </div>
      <TimetableView
        deptCode={student.class.department.code}
        deptName={student.class.department.name}
        section={student.class.section}
        todayDay={day}
      />
    </div>
  );
}
