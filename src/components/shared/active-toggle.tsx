"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Switch } from "@/components/ui/inputs";

/**
 * کلید فعال/غیرفعال — اکشن سرور bind‌شده را فراخوانی می‌کند
 */
export function ActiveToggle({
  action,
  checked,
  disabledTitle,
}: {
  action: () => Promise<{ error?: string } | void>;
  checked: boolean;
  disabledTitle?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Switch
      checked={checked}
      disabled={pending}
      title={disabledTitle}
      onCheckedChange={() => {
        startTransition(async () => {
          await action();
          router.refresh();
        });
      }}
    />
  );
}
