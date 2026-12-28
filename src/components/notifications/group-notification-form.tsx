"use client";

import { useMemo, useState } from "react";
import { Send, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/inputs";
import { Card } from "@/components/ui/card";
import { faNumber } from "@/lib/utils";
import {
  GROUP_NOTIFICATION_BODY_MAX,
  GROUP_NOTIFICATION_TITLE_MAX,
} from "@/lib/validation";

export interface GroupNotificationOption {
  id: number;
  courseId: number;
  code: string;
  enrollmentCount: number;
}

export interface GroupNotificationCourseOption {
  id: number;
  title: string;
}

/**
 * آپدیت ۲۶ — فرم ارسال اعلان به گروه‌های یک دوره.
 * انتخاب «دوره» سپس یک یا چند گروه یا همه گروه‌های همان دوره.
 * ارسال به API سمت سرور انجام می‌شود؛ محدودیت دسترسی همان‌جا اعمال می‌شود.
 */
export function GroupNotificationForm({
  courses,
  groups,
  requestId,
  scopeLabel,
}: {
  courses: GroupNotificationCourseOption[];
  groups: GroupNotificationOption[];
  requestId: string;
  scopeLabel: string;
}) {
  const [courseId, setCourseId] = useState<string>(courses[0] ? String(courses[0].id) : "");
  const [selected, setSelected] = useState<number[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const courseGroups = useMemo(
    () => groups.filter((group) => String(group.courseId) === courseId),
    [groups, courseId]
  );

  const selectedGroups = courseGroups.filter((group) => selected.includes(group.id));
  const recipientCount = selectedGroups.reduce(
    (sum, group) => sum + group.enrollmentCount,
    0
  );
  const allSelected =
    courseGroups.length > 0 && courseGroups.every((group) => selected.includes(group.id));

  function toggleGroup(id: number) {
    setSelected((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    );
  }

  function toggleAll() {
    setSelected(allSelected ? [] : courseGroups.map((group) => group.id));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!courseId) {
      setError("دوره را انتخاب کنید.");
      return;
    }
    if (selectedGroups.length === 0) {
      setError("حداقل یک گروه را انتخاب کنید.");
      return;
    }
    // تأیید پیش از ارسال به تعداد زیاد
    if (recipientCount >= 20) {
      const confirmed = window.confirm(
        `این اعلان برای ${recipientCount} هنرجو در ${selectedGroups.length} گروه ارسال می‌شود. ادامه می‌دهید؟`
      );
      if (!confirmed) return;
    }

    const formData = new FormData();
    formData.set("courseId", courseId);
    formData.set("title", title);
    formData.set("body", body);
    formData.set("requestId", requestId);
    for (const group of selectedGroups) formData.append("groupIds", String(group.id));

    setPending(true);
    try {
      const response = await fetch("/api/notifications/group", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        setError(payload.error ?? "ارسال اعلان ناموفق بود.");
        return;
      }
      setSuccess(payload.message ?? "اعلان ارسال شد.");
    } catch {
      setError("ارتباط با سرور برقرار نشد.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="p-4">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Send className="size-4 text-primary" />
            ارسال اعلان به گروه
          </h2>
          <span className="text-xs text-muted-foreground">{scopeLabel}</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1.5">
            <span className="text-sm font-semibold text-foreground">دوره</span>
            <NativeSelect
              name="courseId"
              value={courseId}
              onChange={(event) => {
                setCourseId(event.target.value);
                setSelected([]);
              }}
              aria-label="دوره"
            >
              {courses.length === 0 ? <option value="">دوره‌ای موجود نیست</option> : null}
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </NativeSelect>
          </label>

          <div className="grid min-w-0 gap-1.5">
            <span className="text-sm font-semibold text-foreground">عنوان اعلان</span>
            <Input
              name="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={GROUP_NOTIFICATION_TITLE_MAX}
              placeholder="عنوان کوتاه و روشن"
              aria-label="عنوان اعلان"
            />
          </div>
        </div>

        <div className="grid min-w-0 gap-1.5">
          <span className="text-sm font-semibold text-foreground">متن اعلان</span>
          <textarea
            name="body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={GROUP_NOTIFICATION_BODY_MAX}
            rows={3}
            placeholder="متن اعلان برای هنرجویان گروه‌های انتخاب‌شده…"
            aria-label="متن اعلان"
            className="ui-field min-h-28 resize-y"
          />
          <span className="text-xs text-muted-foreground">
            حداکثر {faNumber(GROUP_NOTIFICATION_BODY_MAX)} کاراکتر
          </span>
        </div>

        <div className="space-y-2 rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-secondary-foreground">
              <Users className="size-3.5 text-primary" />
              گروه‌های این دوره
            </span>
            {courseGroups.length > 0 ? (
              <Button type="button" variant="ghost" size="sm" onClick={toggleAll}>
                {allSelected ? "پاک‌کردن انتخاب" : "همه گروه‌های این دوره"}
              </Button>
            ) : null}
          </div>

          {courseGroups.length === 0 ? (
            <p className="text-xs text-muted-foreground">برای این دوره گروهی تعریف نشده است.</p>
          ) : (
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {courseGroups.map((group) => (
                <li key={group.id}>
                  <label className="group-choice">
                    <input
                      type="checkbox"
                      checked={selected.includes(group.id)}
                      onChange={() => toggleGroup(group.id)}
                      className="size-4 shrink-0 accent-primary"
                    />
                    <span className="font-semibold">گروه {group.code}</span>
                    <span className="text-xs text-muted-foreground">
                      {faNumber(group.enrollmentCount)} هنرجو
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="gradient" disabled={pending}>
            <Send />
            {pending ? "در حال ارسال…" : "ارسال اعلان"}
          </Button>
          <span className="text-xs font-semibold text-muted-foreground">
            گیرندگان: {faNumber(recipientCount)} هنرجو در {faNumber(selectedGroups.length)} گروه
          </span>
        </div>

        {error ? (
          <p className="ui-feedback text-destructive">{error}</p>
        ) : null}
        {success ? (
          <p className="ui-feedback text-success">
            {success}
          </p>
        ) : null}
        <Label className="sr-only" htmlFor="group-notification-request">
          شناسه درخواست
        </Label>
        <input id="group-notification-request" type="hidden" name="requestId" value={requestId} readOnly />
      </form>
    </Card>
  );
}

/** فهرست اعلان‌های گروهی ارسال‌شده با شمارش گیرندگان */
export function GroupBroadcastList({
  rows,
  emptyText = "هنوز اعلان گروهی ارسال نشده است.",
}: {
  rows: Array<{
    id: number;
    actorName: string;
    title: string;
    courseTitle: string;
    groupCodes: string[];
    recipients: number;
    createdAtLabel: string;
  }>;
  emptyText?: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="rounded-xl bg-surface-inset px-3 py-6 text-center text-xs text-muted-foreground">
        {emptyText}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border/60">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-start gap-2 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-foreground">{row.title}</p>
            <p className="text-xs text-muted-foreground">
              {row.courseTitle}
              {row.groupCodes.length > 0
                ? ` — گروه ${row.groupCodes.join("، ")}`
                : ""}
            </p>
          </div>
          <div className="text-end text-xs text-muted-foreground">
            <p className="font-semibold text-secondary-foreground">{faNumber(row.recipients)} گیرنده</p>
            <p>
              {row.actorName} · {row.createdAtLabel}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
