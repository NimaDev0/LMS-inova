"use client";

import * as React from "react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { Layers, ArrowRight, BookOpen, FileText, ListOrdered, Loader2, Search } from "lucide-react";
import { GroupSessionsPanel } from "@/components/course-management/group-sessions-ui";
import { GroupHandoutsPanel } from "@/components/course-management/group-handouts-ui";
import { SessionListSkeleton } from "@/components/course-management/session-skeleton";
import { Input, NativeSelect } from "@/components/ui/inputs";
import { Button } from "@/components/ui/button";
import type { GroupSessionInitial, SessionGroupRow } from "@/lib/group-sessions-types";
import type { GroupHandoutInitial } from "@/lib/group-handouts-types";
import type { TeacherContentCourseSection } from "@/lib/teacher-content-groups";
import { cn, faNumber } from "@/lib/utils";

const base = "/teacher/sessions";
const batch = 12;
const href = (id: number, files: boolean) =>
  `${base}?group=${id}${files ? "&tab=handouts" : ""}`;

function normalize(text: string) {
  return text.toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک")
    .replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16))
    .replace(/[\s\u200c]+/g, " ").trim();
}

function ContentIcon({ files }: { files: boolean }) {
  const { pending } = useLinkStatus();
  const Icon = pending ? Loader2 : files ? FileText : ListOrdered;
  return <Icon className={cn("size-4 shrink-0", pending && "animate-spin")} aria-hidden="true" />;
}

export function TeacherContentWorkspace({
  sections, selectedGroup, sessionsInitial, handoutsInitial, maxMb,
}: {
  sections: TeacherContentCourseSection[];
  selectedGroup: SessionGroupRow | null;
  sessionsInitial: GroupSessionInitial | null;
  handoutsInitial: GroupHandoutInitial | null;
  maxMb: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [search, setSearch] = React.useState("");
  const [course, setCourse] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [limit, setLimit] = React.useState(batch);
  const files = Boolean(handoutsInitial);
  const group = selectedGroup;
  const term = normalize(search);
  const matches = React.useMemo(() => {
    if (group) return [];
    return sections.filter(s => !course || String(s.courseId) === course).map(section => ({
      ...section,
      groups: section.groups.filter(g => {
        if (status === "active" && !g.isActive) return false;
        if (status === "inactive" && g.isActive) return false;
        if (status === "empty" && g.sessionCount) return false;
        if (status === "no-files" && g.materialCount) return false;
        return !term || normalize(section.courseTitle + " " + g.code).includes(term);
      }),
    })).filter(s => s.groups.length);
  }, [sections, course, term, status, group]);

  if (group?.courseId) {
    const courseId = group.courseId;
    return (
      <div className="space-y-5">
        <div className="teacher-selection">
          <Link href={base} prefetch={false} className="inline-flex items-center gap-2 text-sm font-bold text-primary">
            <ArrowRight className="size-4" />همه گروه‌ها
          </Link>
          <NativeSelect
            className="min-w-0 sm:w-64"
            aria-label="تغییر دوره و گروه"
            value={group.id}
            disabled={pending}
            onChange={event => {
              const id = Number(event.target.value);
              if (id !== group.id) startTransition(() => router.push(href(id, files), { scroll: false }));
            }}
          >
            {sections.map(s => (
              <optgroup key={s.courseId} label={s.courseTitle}>
                {s.groups.map(g => (
                  <option key={g.id} value={g.id}>گروه {g.code} · {s.courseTitle}{g.isActive ? "" : " (غیرفعال)"}</option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
          <nav aria-label="محتوای گروه" className="grid w-full grid-cols-2 gap-1 rounded-xl bg-surface-inset p-1 sm:w-auto">
            {[false, true].map(isFile => (
              <Link
                key={String(isFile)}
                href={href(group.id, isFile)}
                aria-current={files === isFile ? "page" : undefined}
                prefetch={false}
                scroll={false}
                onClick={e => { if (isFile === files || pending) e.preventDefault(); }}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-bold text-muted-foreground hover:text-primary aria-[current=page]:bg-card aria-[current=page]:text-primary aria-[current=page]:shadow-soft"
              >
                <ContentIcon files={isFile} />
                {isFile ? "جزوه‌ها" : "جلسات"}
                <span className="teacher-tab-count">{faNumber(isFile ? group.materialCount ?? 0 : group.sessionCount)}</span>
              </Link>
            ))}
          </nav>
        </div>
        {pending ? <SessionListSkeleton rows={3} /> : sessionsInitial ? (
          <GroupSessionsPanel key={group.id} courseId={courseId} group={group}
            basePath={`/teacher/courses/${courseId}/sessions`} initial={sessionsInitial} />
        ) : handoutsInitial ? (
          <GroupHandoutsPanel key={group.id} courseId={courseId} group={group}
            initial={handoutsInitial} maxMb={maxMb} />
        ) : null}
      </div>
    );
  }

  const total = matches.reduce((n, s) => n + s.groups.length, 0);
  let remaining = limit;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-border bg-card p-3 shadow-soft lg:grid-cols-[2fr_1fr_1fr_auto]">
        <div className="relative col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" className="ps-10" value={search} aria-label="نام دوره یا کد گروه"
            placeholder="جست‌وجوی دوره یا کد گروه…" onChange={e => { setSearch(e.target.value); setLimit(batch); }} />
        </div>
        <NativeSelect aria-label="دوره" value={course} onChange={e => { setCourse(e.target.value); setLimit(batch); }}>
          <option value="">همه دوره‌ها</option>
          {sections.map(s => <option key={s.courseId} value={s.courseId}>{s.courseTitle}</option>)}
        </NativeSelect>
        <NativeSelect aria-label="وضعیت گروه" value={status} onChange={e => { setStatus(e.target.value); setLimit(batch); }}>
          <option value="">همه وضعیت‌ها</option>
          <option value="active">فعال</option>
          <option value="inactive">غیرفعال</option>
          <option value="empty">بدون جلسه</option>
          <option value="no-files">بدون جزوه</option>
        </NativeSelect>
        {(course || search || status) && (
          <Button type="button" variant="ghost" size="sm" className="col-span-2 text-primary lg:col-span-1"
            onClick={() => { setCourse(""); setSearch(""); setStatus(""); setLimit(batch); }}>
            پاک کردن فیلترها
          </Button>
        )}
      </div>
      <p className="sr-only" role="status">{faNumber(total)} گروه</p>
      {!total && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">گروهی پیدا نشد. عبارت جست‌وجو یا فیلترها را تغییر دهید.</p>}
      {matches.map(section => {
        if (!remaining) return null;
        const shown = section.groups.slice(0, remaining);
        remaining -= shown.length;
        return (
          <section key={section.courseId} className="space-y-3">
            <h2 className="flex items-center gap-2 font-bold wrap-anywhere">
              <BookOpen className="size-5 shrink-0 text-primary" />
              {section.courseTitle}
              <span className="teacher-chip shrink-0">{faNumber(section.groups.length)} گروه</span>
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map(g => (
                <article key={g.id} className="rounded-2xl border border-border bg-card p-3 shadow-soft transition-colors hover:border-primary/40">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-bold">
                      <span className="grid size-9 place-items-center rounded-xl bg-brand-gradient text-white"><Layers className="size-4" /></span>
                      گروه <bdi>{g.code}</bdi>
                    </h3>
                    <span className={cn("rounded-full px-2 py-1 text-xs font-semibold",
                      g.isActive ? "bg-success/10 text-success" : "bg-surface-inset text-muted-foreground")}>
                      {g.isActive ? "فعال" : "غیرفعال"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[false, true].map(isFile => (
                      <Button asChild key={String(isFile)} size="sm" variant={isFile ? "outline" : "secondary"}
                        className="min-h-11 gap-1.5 px-1 text-primary">
                        <Link href={href(g.id, isFile)} prefetch={false}
                          aria-label={`${isFile ? "جزوه‌های" : "جلسات"} گروه ${g.code}، ${section.courseTitle}`}>
                          <ContentIcon files={isFile} />
                          {faNumber(isFile ? g.materialCount ?? 0 : g.sessionCount)}
                          {isFile ? "جزوه" : "جلسه"}
                        </Link>
                      </Button>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
      {total > limit && (
        <Button type="button" variant="outline" className="mx-auto flex" onClick={() => setLimit(n => n + batch)}>
          نمایش گروه‌های بیشتر ({faNumber(total - limit)})
        </Button>
      )}
    </div>
  );
}
