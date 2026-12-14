"use client";

import * as React from "react";
import {
  CalendarDays,
  Clock,
  MapPin,
  UserRound,
  Info,
  Layers,
  ChevronLeft,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  faDigits,
  formatClock,
  formatJalaliRange,
  WEEKDAY_NAMES,
  WEEKDAY_SHORT_NAMES,
} from "@/lib/jalali";

export interface ScheduleClassView {
  id: number;
  courseId: number;
  groupId?: number | null;
  groupCode?: string | null;
  courseTitle: string;
  teacherId: number;
  teacherName: string;
  weekday: number;
  startMinutes: number;
  endMinutes: number;
  validFromISO: string;
  validToISO: string;
  location: string | null;
  description: string;
  isActive: boolean;
  status: "ACTIVE" | "INACTIVE" | "EXPIRED" | "UPCOMING";
}

/**
 * رنگ دوره‌ها از توکن‌های هویتی بنفش/آبی INOVA و مقیاس‌های وضعیت ساخته می‌شود؛
 * همه کلاس‌ها از یک نگاشت ثابت استفاده می‌کنند تا در Light و Dark خوانا بمانند.
 */
const COURSE_TONES = [
  { card: "border-violet-300/70 bg-violet-50", bar: "bg-violet-500", dot: "bg-violet-500" },
  { card: "border-blue-300/70 bg-blue-50", bar: "bg-blue-500", dot: "bg-blue-500" },
  { card: "border-emerald-300/70 bg-emerald-50", bar: "bg-emerald-500", dot: "bg-emerald-500" },
  { card: "border-amber-300/70 bg-amber-50", bar: "bg-amber-500", dot: "bg-amber-500" },
  { card: "border-rose-300/70 bg-rose-50", bar: "bg-rose-500", dot: "bg-rose-500" },
  { card: "border-indigo-300/70 bg-indigo-50", bar: "bg-indigo-500", dot: "bg-indigo-500" },
] as const;

function toneFor(courseId: number) {
  return COURSE_TONES[Math.abs(courseId) % COURSE_TONES.length];
}

const HOUR_HEIGHT = 68;
const MIN_GRID_MINUTES = 7 * 60;
const MAX_GRID_MINUTES = 23 * 60;
const MIN_VISIBLE_MINUTES = 8 * 60;

/**
 * حداقل عرض خوانا برای هر ستون موازی (پیکسل) و حداقل عرض یک روز.
 * عرض کارت‌ها هرگز از این مقدار کمتر نمی‌شود؛ اگر هفته در صفحه جا نشود،
 * جدول به‌صورت افقی اسکرول می‌شود (کارت‌ها از ستون روز بیرون نمی‌زنند).
 */
const MIN_CARD_WIDTH = 118;
const MIN_DAY_WIDTH = 132;
/** بیشترین تعداد ستون موازی؛ بقیه در گزینه «مشاهده همه» جمع می‌شوند */
const MAX_PARALLEL_COLUMNS = 3;

/** یک گروه پیوسته از کلاس‌های هم‌پوشان در یک روز */
interface DayCluster {
  items: ScheduleClassView[];
  start: number;
  end: number;
  /** تعداد مسیرهای موازی واقعی */
  lanes: number;
  laneById: Map<number, number>;
  /** تعداد ستون‌های نمایشی (حداکثر ۳) */
  columns: number;
  /** تعداد مسیرهایی که به‌صورت کارت نمایش داده می‌شوند */
  visibleLanes: number;
  /** کلاس‌های منتقل‌شده به فهرست «مشاهده همه» */
  hidden: ScheduleClassView[];
}

/**
 * چیدمان کامل یک روز:
 * ۱) کلاس‌ها بر اساس هم‌پوشانی واقعی زمانی به گروه‌های پیوسته تقسیم می‌شوند؛
 *    کلاس‌های پشت‌سرهم (پایان یکی = شروع بعدی) هم‌پوشان محسوب نمی‌شوند.
 * ۲) داخل هر گروه، هر کلاس در نخستین مسیر آزاد قرار می‌گیرد (بدون هم‌پوشانی).
 * ۳) اگر گروه بیش از ظرفیت ستون‌ها مسیر داشته باشد، مسیرهای اضافه حذف نمی‌شوند؛
 *    در گزینه «مشاهده همه +N» همان بازه زمانی جمع می‌شوند.
 */
function clusterDay(items: ScheduleClassView[]): DayCluster[] {
  const sorted = [...items].sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes
  );

  const clusters: DayCluster[] = [];
  for (const item of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && item.startMinutes < last.end) {
      last.items.push(item);
      last.end = Math.max(last.end, item.endMinutes);
    } else {
      clusters.push({
        items: [item],
        start: item.startMinutes,
        end: item.endMinutes,
        lanes: 1,
        laneById: new Map(),
        columns: 1,
        visibleLanes: 1,
        hidden: [],
      });
    }
  }

  for (const cluster of clusters) {
    const laneEnds: number[] = [];
    for (const item of cluster.items) {
      let lane = laneEnds.findIndex((end) => end <= item.startMinutes);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.endMinutes);
      } else {
        laneEnds[lane] = item.endMinutes;
      }
      cluster.laneById.set(item.id, lane);
    }

    cluster.lanes = Math.max(1, laneEnds.length);
    cluster.columns = Math.min(cluster.lanes, MAX_PARALLEL_COLUMNS);
    cluster.visibleLanes =
      cluster.lanes <= MAX_PARALLEL_COLUMNS ? cluster.lanes : MAX_PARALLEL_COLUMNS - 1;
    cluster.hidden = cluster.items.filter(
      (item) => (cluster.laneById.get(item.id) ?? 0) >= cluster.visibleLanes
    );
  }

  return clusters;
}

function gridBounds(items: ScheduleClassView[]) {
  if (items.length === 0) return { start: 8 * 60, end: 18 * 60 };
  const minStart = Math.min(...items.map((item) => item.startMinutes));
  const maxEnd = Math.max(...items.map((item) => item.endMinutes));
  const start = Math.max(MIN_GRID_MINUTES, Math.floor(minStart / 60) * 60);
  const rawEnd = Math.min(MAX_GRID_MINUTES, Math.ceil(maxEnd / 60) * 60);
  const end = Math.max(rawEnd, start + MIN_VISIBLE_MINUTES);
  return { start, end: Math.min(end, 24 * 60) };
}

function durationLabel(item: ScheduleClassView): string {
  const minutes = Math.max(0, item.endMinutes - item.startMinutes);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours && rest) return `${faDigits(hours)} ساعت و ${faDigits(rest)} دقیقه`;
  if (hours) return `${faDigits(hours)} ساعت`;
  return `${faDigits(rest)} دقیقه`;
}

/** جزئیات کامل یک کلاس — قابل استفاده در پنجره تک‌کلاس و فهرست هم‌زمان‌ها */
function ClassMeta({ item, detailed }: { item: ScheduleClassView; detailed?: boolean }) {
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
        <UserRound className="size-3.5 shrink-0 text-slate-500" />
        <span className="break-words">{item.teacherName}</span>
      </p>
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-bold tabular-nums text-slate-700">
        <Clock className="size-3.5 shrink-0 text-slate-500" />
        {formatClock(item.startMinutes)} تا {formatClock(item.endMinutes)}
        <span className="rounded-md bg-card/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
          {durationLabel(item)}
        </span>
      </p>
      {item.location ? (
        <p className="flex items-center gap-1.5 text-xs text-slate-600">
          <MapPin className="size-3.5 shrink-0 text-slate-500" />
          <span className="break-words">{item.location}</span>
        </p>
      ) : null}
      {detailed ? (
        <p className="flex items-start gap-1.5 text-xs text-slate-600">
          <CalendarDays className="mt-0.5 size-3.5 shrink-0 text-slate-500" />
          <span className="break-words">
            {formatJalaliRange(new Date(item.validFromISO), new Date(item.validToISO))}
          </span>
        </p>
      ) : null}
      {detailed && item.description ? (
        <p className="rounded-lg bg-card/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-600">
          {item.description}
        </p>
      ) : null}
    </div>
  );
}

/** پنجره جزئیات یک کلاس */
function ClassDetails({
  item,
  onClose,
}: {
  item: ScheduleClassView | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-w-md">
        {item ? (
          <>
            <DialogHeader className="border-b-0 my-5">
              <DialogTitle className="flex items-start gap-2">
                <span
                  className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", toneFor(item.courseId).dot)}
                />
                <span className="break-words">
                  {item.groupCode ? `${item.courseTitle} - ${item.groupCode}` : item.courseTitle}
                </span>
              </DialogTitle>
              <DialogDescription>
                {WEEKDAY_NAMES[item.weekday]} — {formatClock(item.startMinutes)} تا{" "}
                {formatClock(item.endMinutes)}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 pt-2 text-sm">
              <ClassMeta item={item} detailed />
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Info className="size-3.5" />
                این برنامه ثابت هفتگی است و هر هفته در بازه اعتبار تکرار می‌شود.
              </p>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface GroupState {
  weekday: number;
  items: ScheduleClassView[];
}

/** پنجره فهرست کامل کلاس‌های هم‌زمان یک روز و بازه زمانی */
function ClassGroupDialog({
  group,
  onClose,
  onSelect,
}: {
  group: GroupState | null;
  onClose: () => void;
  onSelect: (item: ScheduleClassView) => void;
}) {
  const items = React.useMemo(
    () =>
      group
        ? [...group.items].sort(
            (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes
          )
        : [],
    [group]
  );
  const start = items.length ? Math.min(...items.map((item) => item.startMinutes)) : 0;
  const end = items.length ? Math.max(...items.map((item) => item.endMinutes)) : 0;

  return (
    <Dialog open={Boolean(group)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-w-xl">
        {group ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Layers className="size-5 text-violet-500" />
                کلاس‌های هم‌زمان — {WEEKDAY_NAMES[group.weekday]}
              </DialogTitle>
              <DialogDescription>
                {faDigits(items.length)} کلاس در بازه {formatClock(start)} تا {formatClock(end)} —
                همه کلاس‌ها در این فهرست قابل مشاهده‌اند.
              </DialogDescription>
            </DialogHeader>

            <ul className="space-y-2.5 pt-3">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(item)}
                    className={cn(
                      "w-full rounded-xl border p-3 text-start shadow-soft transition-shadow hover:shadow-soft-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                      toneFor(item.courseId).card
                    )}
                  >
                    <span className="flex items-start gap-2">
                      <span
                        className={cn(
                          "mt-1.5 size-2.5 shrink-0 rounded-full",
                          toneFor(item.courseId).dot
                        )}
                      />
                      <span className="min-w-0 flex-1 space-y-1.5">
                        <span className="block break-words text-sm font-extrabold leading-snug text-slate-900">
                          {item.groupCode ? `${item.courseTitle} - ${item.groupCode}` : item.courseTitle}
                        </span>
                        <ClassMeta item={item} detailed />
                        <span className="flex items-center gap-1 text-[11px] font-bold text-violet-700">
                          مشاهده جزئیات کامل
                          <ChevronLeft className="size-3.5" />
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function WeeklySchedule({
  classes,
  todayWeekday,
  emptyMessage = "هنوز برنامه‌ای ثبت نشده است.",
  emptyHint,
}: {
  classes: ScheduleClassView[];
  todayWeekday: number;
  emptyMessage?: string;
  emptyHint?: string;
}) {
  const [selected, setSelected] = React.useState<ScheduleClassView | null>(null);
  const [group, setGroup] = React.useState<GroupState | null>(null);
  const [mobileDay, setMobileDay] = React.useState<number>(() => {
    if (classes.some((item) => item.weekday === todayWeekday)) return todayWeekday;
    const firstWithClass = [0, 1, 2, 3, 4, 5, 6].find((day) =>
      classes.some((item) => item.weekday === day)
    );
    return firstWithClass ?? todayWeekday;
  });

  const byDay = React.useMemo(
    () =>
      [0, 1, 2, 3, 4, 5, 6].map((day) =>
        classes.filter((item) => item.weekday === day)
      ),
    [classes]
  );

  const clustersByDay = React.useMemo(
    () => byDay.map((items) => clusterDay(items)),
    [byDay]
  );

  /** هم‌زمانی هر کلاس — برای برچسب «هم‌زمان» در نمای موبایل */
  const concurrentById = React.useMemo(() => {
    const map = new Map<number, number>();
    for (const clusters of clustersByDay) {
      for (const cluster of clusters) {
        if (cluster.lanes > 1) {
          for (const item of cluster.items) map.set(item.id, cluster.lanes);
        }
      }
    }
    return map;
  }, [clustersByDay]);

  const bounds = React.useMemo(() => gridBounds(classes), [classes]);
  const hours = React.useMemo(() => {
    const list: number[] = [];
    for (let minute = bounds.start; minute < bounds.end; minute += 60) list.push(minute);
    return list;
  }, [bounds]);
  const height = ((bounds.end - bounds.start) / 60) * HOUR_HEIGHT;

  /** عرض ستون هر روز بر اساس بیشترین تعداد کلاس موازی همان روز */
  const dayWidths = React.useMemo(
    () =>
      clustersByDay.map((clusters) => {
        const maxColumns = clusters.reduce((max, cluster) => Math.max(max, cluster.columns), 1);
        return Math.max(MIN_DAY_WIDTH, maxColumns * MIN_CARD_WIDTH);
      }),
    [clustersByDay]
  );
  const gridTemplate = React.useMemo(
    () => `54px ${dayWidths.map((width) => `minmax(${width}px, 1fr)`).join(" ")}`,
    [dayWidths]
  );

  const mobileItems = byDay[mobileDay] ?? [];
  const total = classes.length;
  const legendCourses = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const item of classes) {
      if (!map.has(item.courseId)) map.set(item.courseId, item.courseTitle);
    }
    return Array.from(map.entries()).slice(0, 4);
  }, [classes]);

  function openGroup(weekday: number, items: ScheduleClassView[]) {
    setGroup({ weekday, items });
  }

  if (total === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-5 py-12 text-center">
        <span className="neu-inset flex size-14 items-center justify-center rounded-2xl text-muted-foreground">
          <CalendarDays className="size-6" />
        </span>
        <p className="text-sm font-bold text-foreground">{emptyMessage}</p>
        {emptyHint ? (
          <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">{emptyHint}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
          <Clock className="size-3.5 text-violet-500" />
          {faDigits(total)} کلاس در هفته — زمان‌ها به وقت تهران
        </p>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {legendCourses.map(([courseId, courseTitle]) => (
            <span
              key={courseId}
              className="inline-flex max-w-52 items-center gap-1.5 rounded-full bg-surface-inset px-2.5 py-1 text-[10px] font-semibold text-muted-foreground"
            >
              <span className={cn("size-1.5 shrink-0 rounded-full", toneFor(courseId).dot)} />
              <span className="truncate">{courseTitle}</span>
            </span>
          ))}
        </div>
      </div>

      {/* ---------- دسکتاپ: جدول هفتگی ---------- */}
      <div className="hidden rounded-2xl border border-border bg-card p-3 shadow-soft lg:block">
        <div className="overflow-x-auto pb-1">
          <div style={{ minWidth: 54 + dayWidths.reduce((sum, width) => sum + width, 0) }}>
            <div className="grid" style={{ gridTemplateColumns: gridTemplate }}>
              <div aria-hidden="true" />
              {WEEKDAY_NAMES.map((name, index) => {
                const isToday = index === todayWeekday;
                return (
                  <div
                    key={name}
                    className={cn(
                      "mx-0.5 mb-2 rounded-xl px-2 py-2 text-center",
                      isToday ? "bg-brand-gradient-soft" : "bg-surface-inset/60"
                    )}
                  >
                    <p
                      className={cn(
                        "text-xs font-bold",
                        isToday ? "text-accent-foreground" : "text-muted-foreground"
                      )}
                    >
                      {name}
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">
                      {faDigits(byDay[index]?.length ?? 0)} کلاس
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="grid" style={{ gridTemplateColumns: gridTemplate }}>
              <div className="relative" style={{ height }}>
                {hours.map((minute) => (
                  <span
                    key={minute}
                    className="absolute end-2 -translate-y-1/2 text-[10px] font-bold tabular-nums text-muted-foreground"
                    style={{ top: ((minute - bounds.start) / 60) * HOUR_HEIGHT }}
                  >
                    {formatClock(minute)}
                  </span>
                ))}
              </div>

              {byDay.map((dayItems, dayIndex) => {
                const clusters = clustersByDay[dayIndex] ?? [];
                return (
                  <div
                    key={WEEKDAY_SHORT_NAMES[dayIndex]}
                    className={cn(
                      "relative border-s border-border/60",
                      dayIndex === todayWeekday && "bg-violet-500/[0.035]"
                    )}
                    style={{ height }}
                  >
                    {hours.map((minute) => (
                      <span
                        key={minute}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 border-t border-border/40"
                        style={{ top: ((minute - bounds.start) / 60) * HOUR_HEIGHT }}
                      />
                    ))}

                    {clusters.map((cluster, clusterIndex) => {
                      const columnPercent = 100 / cluster.columns;
                      const gap = 4;
                      const visible = cluster.items.filter(
                        (item) => (cluster.laneById.get(item.id) ?? 0) < cluster.visibleLanes
                      );
                      const hiddenStart = cluster.hidden.length
                        ? Math.min(...cluster.hidden.map((item) => item.startMinutes))
                        : 0;
                      const hiddenEnd = cluster.hidden.length
                        ? Math.max(...cluster.hidden.map((item) => item.endMinutes))
                        : 0;

                      return (
                        <React.Fragment key={`${dayIndex}-${clusterIndex}`}>
                          {visible.map((item) => {
                            const tone = toneFor(item.courseId);
                            const lane = cluster.laneById.get(item.id) ?? 0;
                            const top = ((item.startMinutes - bounds.start) / 60) * HOUR_HEIGHT + 2;
                            const cardHeight = Math.max(
                              20,
                              ((item.endMinutes - item.startMinutes) / 60) * HOUR_HEIGHT - 4
                            );
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setSelected(item)}
                                className={cn(
                                  "group absolute overflow-hidden rounded-xl border p-1.5 text-start shadow-soft transition-[transform,box-shadow] duration-150 ease-[var(--ease-out)] hover:z-10 hover:shadow-soft-lg active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                                  tone.card
                                )}
                                style={{
                                  top,
                                  height: cardHeight,
                                  insetInlineStart: `calc(${lane * columnPercent}% + ${gap / 2}px)`,
                                  width: `calc(${columnPercent}% - ${gap}px)`,
                                }}
                                title={`${item.courseTitle} — ${item.teacherName} — ${formatClock(
                                  item.startMinutes
                                )} تا ${formatClock(item.endMinutes)}`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "absolute inset-y-1 start-0 w-1 rounded-full",
                                    tone.bar
                                  )}
                                />
                                <span className="block ps-2 text-[10px] font-bold tabular-nums text-slate-700">
                                  {formatClock(item.startMinutes)}–{formatClock(item.endMinutes)}
                                </span>
                                <span className="mt-0.5 block ps-2 text-[11px] font-extrabold leading-tight text-slate-900 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden break-words">
                                  {item.groupCode ? `${item.courseTitle} - ${item.groupCode}` : item.courseTitle}
                                </span>
                                {cardHeight >= 76 ? (
                                  <span className="mt-0.5 block ps-2 text-[10px] font-semibold leading-tight text-slate-600 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden break-words">
                                    {item.teacherName}
                                  </span>
                                ) : null}
                                {cardHeight >= 124 && item.location ? (
                                  <span className="mt-0.5 block truncate ps-2 text-[10px] text-slate-500">
                                    {item.location}
                                  </span>
                                ) : null}
                              </button>
                            );
                          })}

                          {cluster.hidden.length ? (
                            <button
                              type="button"
                              onClick={() =>
                                openGroup(cluster.items[0].weekday, cluster.items)
                              }
                              className="absolute flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xl border border-dashed border-violet-300 bg-violet-50/80 p-1 text-center shadow-soft transition-colors hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                              style={{
                                top:
                                  ((hiddenStart - bounds.start) / 60) * HOUR_HEIGHT + 2,
                                height: Math.max(
                                  40,
                                  ((hiddenEnd - hiddenStart) / 60) * HOUR_HEIGHT - 4
                                ),
                                insetInlineStart: `calc(${
                                  cluster.visibleLanes * columnPercent
                                }% + ${gap / 2}px)`,
                                width: `calc(${columnPercent}% - ${gap}px)`,
                              }}
                              title={`مشاهده همه ${cluster.hidden.length} کلاس هم‌زمان`}
                            >
                              <span className="text-[12px] font-black tabular-nums text-violet-700">
                                +{faDigits(cluster.hidden.length)}
                              </span>
                              <span className="text-[9.5px] font-bold leading-tight text-violet-700">
                                مشاهده همه
                              </span>
                            </button>
                          ) : null}
                        </React.Fragment>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ---------- موبایل/تبلت: انتخاب روز + فهرست عمودی ---------- */}
      <div className="space-y-3 lg:hidden">
        <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {WEEKDAY_SHORT_NAMES.map((short, index) => {
            const active = index === mobileDay;
            const count = byDay[index]?.length ?? 0;
            return (
              <button
                key={short}
                type="button"
                onClick={() => setMobileDay(index)}
                aria-pressed={active}
                className={cn(
                  "flex min-w-11 flex-1 flex-col items-center gap-0.5 rounded-xl px-2 py-2 text-[11px] font-bold transition-colors duration-150",
                  active
                    ? "bg-brand-gradient text-white shadow-[0_8px_18px_-10px_rgba(118,87,246,0.8)]"
                    : "neu-raised text-muted-foreground"
                )}
              >
                <span>{short}</span>
                <span
                  className={cn(
                    "flex size-4 items-center justify-center rounded-full text-[9px] tabular-nums",
                    active
                      ? "bg-white/20 text-white"
                      : count > 0
                        ? "bg-violet-500/15 text-violet-700"
                        : "text-muted-foreground/60"
                  )}
                >
                  {faDigits(count)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-foreground">{WEEKDAY_NAMES[mobileDay]}</h3>
          <span className="text-[11px] font-semibold text-muted-foreground">
            {faDigits(mobileItems.length)} کلاس
          </span>
        </div>

        {mobileItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/60 px-4 py-8 text-center text-xs font-semibold text-muted-foreground">
            در این روز کلاسی برگزار نمی‌شود.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {[...mobileItems]
              .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes)
              .map((item, index) => {
                const tone = toneFor(item.courseId);
                const concurrent = concurrentById.get(item.id) ?? 0;
                return (
                  <li
                    key={item.id}
                    className="rise"
                    style={{ "--i": index } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      onClick={() => setSelected(item)}
                      className={cn(
                        "relative flex w-full items-stretch gap-3 overflow-hidden rounded-2xl border p-3 text-start shadow-soft transition-transform duration-150 active:scale-[0.99]",
                        tone.card
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn("w-1.5 shrink-0 rounded-full", tone.bar)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="rounded-md bg-card/80 px-1.5 py-0.5 text-[11px] font-black tabular-nums text-slate-900">
                            {formatClock(item.startMinutes)} تا {formatClock(item.endMinutes)}
                          </span>
                          {concurrent > 1 ? (
                            <span className="rounded-full bg-violet-600/10 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                              هم‌زمان با {faDigits(concurrent - 1)} کلاس دیگر
                            </span>
                          ) : null}
                          {item.location ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600">
                              <MapPin className="size-3" />
                              {item.location}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1.5 block break-words text-sm font-extrabold leading-snug text-slate-900">
                          {item.groupCode ? `${item.courseTitle} - ${item.groupCode}` : item.courseTitle}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                          <UserRound className="size-3 shrink-0" />
                          <span className="break-words">{item.teacherName}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
      </div>

      <ClassGroupDialog
        group={group}
        onClose={() => setGroup(null)}
        onSelect={(item) => {
          setGroup(null);
          setSelected(item);
        }}
      />
      <ClassDetails item={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

/** نشان وضعیت برنامه برای فهرست مدیریت */
export function ScheduleStatusBadge({ status }: { status: ScheduleClassView["status"] }) {
  const map: Record<ScheduleClassView["status"], { label: string; className: string }> = {
    ACTIVE: { label: "فعال", className: "bg-success/15 text-success" },
    INACTIVE: { label: "غیرفعال", className: "bg-slate-500/15 text-slate-600" },
    EXPIRED: { label: "منقضی‌شده", className: "bg-warning/15 text-warning" },
    UPCOMING: { label: "در انتظار شروع", className: "bg-info/15 text-info" },
  };
  const config = map[status];
  return (
    <Badge variant="secondary" className={cn("rounded-full font-bold", config.className)}>
      {config.label}
    </Badge>
  );
}
