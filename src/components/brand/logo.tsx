type LogoProps = {
  className?: string;
  markClassName?: string;
  subtitle?: boolean;
  light?: boolean;
};

// The supplied bilingual artwork already includes the wordmark.
export function InovaLogo({ className, markClassName, subtitle = true, light }: LogoProps) {
  const width = light ? "clamp(9rem, 48vw, 13rem)" : subtitle
    ? "clamp(7rem, 30vw, 10.5rem)"
    : "clamp(6rem, 27vw, 8.5rem)";
  return (
    <div className={`flex min-w-0 max-w-full items-center ${className ?? ""}`} style={{ width }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/inova-logo.webp?v=89da8474"
        alt="مرکز هوش مصنوعی اینوا"
        width={1040}
        height={247}
        style={{ width: "100%" }}
        className={`${markClassName ?? "size-10"} block min-w-0 rounded-lg object-contain dark:bg-transparent dark:p-1 ${light ? "bg-white p-1" : ""}`}
        decoding="async"
        draggable={false}
      />
    </div>
  );
}
