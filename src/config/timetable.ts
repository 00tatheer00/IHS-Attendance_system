export interface TimetableSlot {
  id: string;
  /** 1 = Mon, 2 = Tue, 3 = Wed, 4 = Thu */
  day: 1 | 2 | 3 | 4;
  dayLabel: "Mon" | "Tue" | "Wed" | "Thu";
  /** 24-hour PKT start time (HH:MM) */
  start: string;
  /** 24-hour PKT end time (HH:MM) */
  end: string;
  timeLabel: string;
  dept: "CAR" | "DEN" | "MLT" | "SUR";
  /** null means both Section A and Section B */
  section: "A" | "B" | null;
  title: string;
  room: string | null;
}

export const TIMETABLE_META = {
  title: "Weekly Timetable",
  subtitle: "Hamas & Tatheer · Monday–Thursday",
  teachers: "Hamas & Tatheer",
} as const;

export const TIMETABLE_COLUMNS = [
  "8:30-9:30",
  "9:30-10:30",
  "10:30-12:00",
  "12:00-1:00",
  "1:00-2:00",
  "2:00 - 3:30",
] as const;

export const TIMETABLE_DAYS: { day: 1 | 2 | 3 | 4; short: "Mon" | "Tue" | "Wed" | "Thu"; full: string }[] = [
  { day: 1, short: "Mon", full: "Monday" },
  { day: 2, short: "Tue", full: "Tuesday" },
  { day: 3, short: "Wed", full: "Wednesday" },
  { day: 4, short: "Thu", full: "Thursday" },
];

export const TIMETABLE_SLOTS: (TimetableSlot & { col: number })[] = [
  // Monday
  { id: "mon-den-a", day: 1, dayLabel: "Mon", col: 0, start: "08:30", end: "09:30", timeLabel: "8:30–9:30", dept: "DEN", section: "A", title: "Dental A", room: "GE 14" },
  { id: "mon-den-b", day: 1, dayLabel: "Mon", col: 1, start: "09:30", end: "10:30", timeLabel: "9:30–10:30", dept: "DEN", section: "B", title: "Dental B", room: "GE 15" },
  { id: "mon-mlt-ab", day: 1, dayLabel: "Mon", col: 2, start: "10:30", end: "12:00", timeLabel: "10:30–12:00", dept: "MLT", section: null, title: "MLT A, B", room: "GE 13" },
  { id: "mon-car-b", day: 1, dayLabel: "Mon", col: 4, start: "13:00", end: "14:00", timeLabel: "1:00–2:00", dept: "CAR", section: "B", title: "Cardio B Lab", room: null },

  // Tuesday
  { id: "tue-den-a", day: 2, dayLabel: "Tue", col: 0, start: "08:30", end: "09:30", timeLabel: "8:30–9:30", dept: "DEN", section: "A", title: "Dental A", room: "GE 14" },
  { id: "tue-den-b", day: 2, dayLabel: "Tue", col: 1, start: "09:30", end: "10:30", timeLabel: "9:30–10:30", dept: "DEN", section: "B", title: "Dental B", room: "GE 15" },
  { id: "tue-car-a", day: 2, dayLabel: "Tue", col: 2, start: "10:30", end: "12:00", timeLabel: "10:30–12:00", dept: "CAR", section: "A", title: "Cardio A Lab + Class", room: null },
  { id: "tue-car-b", day: 2, dayLabel: "Tue", col: 4, start: "13:00", end: "14:00", timeLabel: "1:00–2:00", dept: "CAR", section: "B", title: "Cardio B Lab", room: null },

  // Wednesday
  { id: "wed-sur-ab", day: 3, dayLabel: "Wed", col: 1, start: "09:30", end: "10:30", timeLabel: "9:30–10:30", dept: "SUR", section: null, title: "Surgical A, B", room: null },
  { id: "wed-den-b", day: 3, dayLabel: "Wed", col: 2, start: "10:30", end: "12:00", timeLabel: "10:30–12:00", dept: "DEN", section: "B", title: "Dental B Lab", room: null },
  { id: "wed-car-a", day: 3, dayLabel: "Wed", col: 4, start: "13:00", end: "14:00", timeLabel: "1:00–2:00", dept: "CAR", section: "A", title: "Cardio A", room: "GE 13" },

  // Thursday
  { id: "thu-sur-ab", day: 4, dayLabel: "Thu", col: 1, start: "09:30", end: "10:30", timeLabel: "9:30–10:30", dept: "SUR", section: null, title: "Surgical A, B", room: null },
  { id: "thu-den-a", day: 4, dayLabel: "Thu", col: 2, start: "10:30", end: "11:30", timeLabel: "10:30–11:30", dept: "DEN", section: "A", title: "Dental A Lab", room: null },
  { id: "thu-car-b", day: 4, dayLabel: "Thu", col: 3, start: "11:30", end: "12:30", timeLabel: "11:30–12:30", dept: "CAR", section: "B", title: "Cardio B Lab", room: null },
  { id: "thu-sur-lab", day: 4, dayLabel: "Thu", col: 4, start: "13:00", end: "14:00", timeLabel: "1:00–2:00", dept: "SUR", section: null, title: "Surgical Lab", room: null },
  { id: "thu-mlt-ab", day: 4, dayLabel: "Thu", col: 5, start: "14:00", end: "15:30", timeLabel: "2:00–3:30", dept: "MLT", section: null, title: "MLT A, B Lab", room: null },
];

export function timetableForStudent(deptCode: string, section: string | null) {
  return TIMETABLE_SLOTS.filter(
    (s) => s.dept === deptCode && (!s.section || !section || s.section === section),
  );
}

/** Current day-of-week (1=Mon..7=Sun), YYYY-MM-DD, and HH:MM in Pakistan time. */
export function nowInPK(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const dayMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return {
    day: dayMap[get("weekday")] ?? 0,
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hhmm: `${get("hour")}:${get("minute")}`,
  };
}
