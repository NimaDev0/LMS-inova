"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

type Theme = "light" | "dark";
const STORAGE_KEY = "inova-theme";

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

/**
 * سوییچ تم روشن/تیره — انتخاب کاربر در localStorage ذخیره می‌شود
 * (بدون تغییر ساختار دیتابیس یا احراز هویت).
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = React.useState<Theme>("light");
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    const current = document.documentElement.classList.contains("dark") ? "dark" : "light";
    setTheme(current);
    setMounted(true);
  }, []);

  // همگام‌سازی بین چند تب باز
  React.useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY) return;
      const next: Theme = event.newValue === "dark" ? "dark" : "light";
      setTheme(next);
      applyTheme(next);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // حالت خصوصی مرورگر — تم فقط در همین نشست اعمال می‌شود
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={cn("panel-tool theme-toggle", className)}
      aria-label={theme === "dark" ? "تغییر به تم روشن" : "تغییر به تم تیره"}
      title={theme === "dark" ? "تم روشن" : "تم تیره"}
      aria-pressed={theme === "dark"}
    >
      {mounted && theme === "dark" ? (
        <Sun aria-hidden="true" />
      ) : (
        <Moon aria-hidden="true" />
      )}
    </button>
  );
}
