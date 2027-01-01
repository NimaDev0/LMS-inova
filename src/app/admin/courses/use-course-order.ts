import * as React from "react";
import { reorderAdminCoursesAction } from "@/actions/course-listing";
import type { CourseListRow } from "@/lib/course-listing-types";

type Drag = { from: number; to: number; pointer: number };

export function useCourseOrder(
  rows: CourseListRow[],
  setRows: React.Dispatch<React.SetStateAction<CourseListRow[]>>,
  blocked: boolean
) {
  const grid = React.useRef<HTMLDivElement>(null);
  const drag = React.useRef<Drag | null>(null);
  const locked = React.useRef(false);
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState({ text: "", error: false });
  const [preview, setPreview] = React.useState<Drag | null>(null);
  const before = React.useRef(new Map<string, DOMRect>());
  const disabled = blocked || saving || rows.length < 2;

  function display(next: CourseListRow[]) {
    grid.current?.querySelectorAll<HTMLElement>("[data-course]").forEach(card => {
      before.current.set(card.dataset.course!, card.getBoundingClientRect());
    });
    setRows(next);
  }

  React.useLayoutEffect(() => {
    if (!before.current.size) return;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      grid.current?.querySelectorAll<HTMLElement>("[data-course]").forEach(card => {
        const old = before.current.get(card.dataset.course!);
        if (!old) return;
        const now = card.getBoundingClientRect();
        card.animate([
          { transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` },
          { transform: "translate(0,0)" },
        ], { duration: 200, easing: "ease-out" });
      });
    }
    before.current.clear();
  }, [rows]);

  async function move(from: number, to: number) {
    if (disabled || locked.current || from === to || !rows[to] || !rows[from]) return;
    locked.current = true;
    setSaving(true);
    setNotice({ text: "در حال ذخیره ترتیب…", error: false });
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    display(next);
    try {
      const result = await reorderAdminCoursesAction(rows.map(row => row.id), from, to);
      if (result.error) {
        display(rows);
        setNotice({ text: result.error, error: true });
      } else {
        setNotice({ text: "ترتیب دوره‌ها ذخیره شد.", error: false });
      }
    } catch {
      display(rows);
      setNotice({ text: "اتصال برقرار نشد. ترتیب قبلی بازگردانده شد.", error: true });
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  function cancel() {
    drag.current = null;
    setPreview(null);
  }

  function target(event: React.PointerEvent) {
    const card = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-course]");
    return card && grid.current?.contains(card) ? Number(card.getAttribute("data-index")) : -1;
  }

  function handle(index: number): React.ButtonHTMLAttributes<HTMLButtonElement> {
    return {
      disabled: blocked || rows.length < 2,
      "aria-disabled": disabled,
      onPointerDown(event) {
        if (disabled || event.button !== 0 || !event.isPrimary || drag.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { from: index, to: index, pointer: event.pointerId };
        setPreview(drag.current);
      },
      onPointerMove(event) {
        if (drag.current?.pointer !== event.pointerId) return;
        const to = target(event);
        if (to !== drag.current.to) {
          drag.current = { ...drag.current, to };
          setPreview(drag.current);
        }
        if (event.clientY < 70 || event.clientY > window.innerHeight - 70) {
          let parent = grid.current?.parentElement;
          while (parent && !/auto|scroll/.test(getComputedStyle(parent).overflowY)) {
            parent = parent.parentElement;
          }
          (parent ?? window).scrollBy(0, event.clientY < 70 ? -16 : 16);
        }
      },
      onPointerUp(event) {
        if (drag.current?.pointer !== event.pointerId) return;
        const to = target(event);
        cancel();
        void move(index, to);
      },
      onLostPointerCapture: cancel,
      onPointerCancel: cancel,
      onKeyDown(event) {
        if (event.key === "Escape") return cancel();
        const keys: Record<string, number> = {
          ArrowRight: index - 1, ArrowUp: index - 1,
          ArrowLeft: index + 1, ArrowDown: index + 1,
          Home: 0, End: rows.length - 1,
        };
        if (!(event.key in keys)) return;
        event.preventDefault();
        if (event.repeat || drag.current || disabled) return;
        const button = event.currentTarget;
        void move(index, keys[event.key]);
        requestAnimationFrame(() => {
          button.focus({ preventScroll: true });
          button.scrollIntoView({ block: "nearest" });
        });
      },
    };
  }
  return { grid, handle, preview, notice, saving };
}
