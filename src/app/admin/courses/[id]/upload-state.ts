/** وضعیت مشترک برای بارگذاری فایل */
export const MAX_MB_FALLBACK =
  Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB ?? 200) || 200;
