import { FolderOpen } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MaterialUploadForm,
  VideoLinkForm,
  MaterialCard,
  type MaterialItem,
} from "@/components/course-management/materials-ui";

/**
 * بخش «محتوای جلسه» برای پنل ادمین و مدرس (Server Component)
 *
 * - منطق و مجوزها دست‌نخورده است؛ فقط چیدمان داخلی محتوای جلسه را یکسان می‌کند.
 * - ستون فرم‌ها در دسکتاپ عرض محدود و خوانا دارد و در تبلت دو فرم کنار هم می‌نشینند.
 * - همه ستون‌ها min-w-0 دارند تا نام فایل طولانی اسکرول افقی نسازد.
 */
export function SessionContentPanel({
  sessionId,
  maxMb,
  materials,
}: {
  sessionId: number;
  maxMb: number;
  materials: MaterialItem[];
}) {
  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(20rem,24rem)_minmax(0,1fr)]">
      {/* فرم‌های افزودن */}
      <div className="grid min-w-0 content-start gap-5 md:grid-cols-2 lg:grid-cols-1">
        <Card className="min-w-0">
          <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
            <CardTitle className="text-sm">بارگذاری فایل آموزشی</CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              جزوه، تصویر یا فایل پیوست این جلسه
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0">
            <MaterialUploadForm sessionId={sessionId} maxMb={maxMb} />
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
            <CardTitle className="text-sm">افزودن لینک ویدیو</CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              لینک ویدیوی آموزشی این جلسه
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0">
            <VideoLinkForm sessionId={sessionId} />
          </CardContent>
        </Card>
      </div>

      {/* فهرست محتواها */}
      <div className="min-w-0 space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          محتوای جلسه ({materials.length.toLocaleString("fa-IR")} مورد)
        </h2>
        {materials.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title="هنوز محتوایی ثبت نشده است"
            description="با فرم‌های بارگذاری فایل یا افزودن لینک ویدیو، محتوای این جلسه را کامل کنید."
            className="min-h-64"
          />
        ) : (
          <div className="min-w-0 space-y-3">
            {materials.map((material) => (
              <MaterialCard key={material.id} material={material} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
