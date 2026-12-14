import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label, NativeSelect } from "@/components/ui/inputs";
import { JalaliDateField } from "@/components/schedule/jalali-date-field";
import { COMPETITION_STATUS_LABELS } from "@/lib/validation";

export interface FilterCourse {
  id: number;
  title: string;
}

export interface FilterGroup {
  id: number;
  label: string;
}

/** نوار فیلتر مسابقات (فرم GET — بدون جاوااسکریپت سمت کلاینت) */
export function CompetitionFilterBar({
  courses,
  groups,
  organizers,
  values,
}: {
  courses: FilterCourse[];
  groups?: FilterGroup[];
  organizers?: FilterCourse[];
  values: {
    status?: string;
    courseId?: string;
    groupId?: string;
    organizerId?: string;
    from?: string;
    to?: string;
    archived?: string;
  };
}) {
  return (
    <form
      method="get"
      className="neu-inset flex flex-wrap items-end gap-3 rounded-2xl p-3"
      aria-label="فیلتر مسابقات"
    >
      <div className="min-w-36 flex-1 space-y-1">
        <Label htmlFor="filter-status" className="text-[11px]">
          وضعیت
        </Label>
        <NativeSelect id="filter-status" name="status" defaultValue={values.status ?? "ALL"}>
          <option value="ALL">همه وضعیت‌ها</option>
          <option value="DRAFT">{COMPETITION_STATUS_LABELS.DRAFT}</option>
          <option value="SCHEDULED">{COMPETITION_STATUS_LABELS.SCHEDULED}</option>
          <option value="ACTIVE">{COMPETITION_STATUS_LABELS.ACTIVE}</option>
          <option value="COMPLETED">{COMPETITION_STATUS_LABELS.COMPLETED}</option>
          <option value="CANCELLED">{COMPETITION_STATUS_LABELS.CANCELLED}</option>
        </NativeSelect>
      </div>

      <div className="min-w-36 flex-1 space-y-1">
        <Label htmlFor="filter-course" className="text-[11px]">
          دوره
        </Label>
        <NativeSelect id="filter-course" name="courseId" defaultValue={values.courseId ?? ""}>
          <option value="">همه دوره‌ها</option>
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title}
            </option>
          ))}
        </NativeSelect>
      </div>

      {groups && groups.length > 0 ? (
        <div className="min-w-36 flex-1 space-y-1">
          <Label htmlFor="filter-group" className="text-[11px]">
            گروه
          </Label>
          <NativeSelect id="filter-group" name="groupId" defaultValue={values.groupId ?? ""}>
            <option value="">همه گروه‌ها</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      {organizers ? (
        <div className="min-w-36 flex-1 space-y-1">
          <Label htmlFor="filter-organizer" className="text-[11px]">
            برگزارکننده
          </Label>
          <NativeSelect
            id="filter-organizer"
            name="organizerId"
            defaultValue={values.organizerId ?? ""}
          >
            <option value="">همه برگزارکنندگان</option>
            {organizers.map((organizer) => (
              <option key={organizer.id} value={organizer.id}>
                {organizer.title}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      <div className="space-y-1">
        <JalaliDateField
          idPrefix="filter-from"
          name="from"
          label="از تاریخ"
          defaultValue={values.from ?? ""}
        />
      </div>
      <div className="space-y-1">
        <JalaliDateField
          idPrefix="filter-to"
          name="to"
          label="تا تاریخ"
          defaultValue={values.to ?? ""}
        />
      </div>

      <label className="flex items-center gap-1.5 pb-2 text-[11px] font-semibold text-muted-foreground">
        <input
          type="checkbox"
          name="archived"
          value="1"
          defaultChecked={values.archived === "1"}
          className="size-3.5 accent-[var(--primary)]"
        />
        نمایش آرشیو
      </label>

      <Button type="submit" size="sm" variant="outline" className="mb-0.5">
        <Filter />
        اعمال فیلتر
      </Button>
    </form>
  );
}
