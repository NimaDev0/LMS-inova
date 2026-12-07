import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { roleHome } from "@/lib/guards";

/** صفحه ریشه — بر اساس نقش هدایت می‌شود */
export default async function RootPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  redirect(roleHome(user.role));
}
