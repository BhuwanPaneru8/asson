import { Suspense } from "react";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { AdminNav } from "@/components/admin/admin-nav";
import { JumpTo, JumpToButton } from "@/components/admin/jump-to";
import { Breadcrumb, PageTabs } from "@/components/admin/page-place";
import { jobOf, ROLE_LABEL } from "@/lib/permissions";

// Every staff page: signed-in staff only (the sign-in page itself, /admin/login, sits outside this group).
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  const [toFulfil, lowStock] = await Promise.all([
    db.order.count({ where: { status: { in: ["PENDING", "CONFIRMED", "PACKED", "RETURN_REQUESTED"] } } }),
    db.variant.count({ where: { stock: { lte: 3 }, product: { status: "ACTIVE" } } }),
  ]);
  const who = { role: user.role, permissions: user.permissions };
  return (
    <div className="flex min-h-screen flex-col bg-canvas print:bg-white lg:flex-row">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[60] focus:bg-ink focus:px-3 focus:py-2 focus:text-white">Skip to content</a>
      <div className="contents print:hidden"><AdminNav badges={{ orders: toFulfil, stock: lowStock }} who={who} person={{ name: user.name, job: jobOf(user.job)?.label ?? ROLE_LABEL[user.role] }} /></div>
      <div className="min-w-0 flex-1">
        <div className="hidden h-16 items-center justify-between gap-6 border-b border-line bg-white px-8 print:!hidden lg:flex">
          <Breadcrumb />
          <JumpToButton />
        </div>
        <Suspense><PageTabs who={who} /></Suspense>
        <main id="main" className="mx-auto max-w-[1440px] p-4 pb-28 md:p-8 md:pb-28 lg:pb-12 print:p-0">{children}</main>
      </div>
      <JumpTo who={who} />
    </div>
  );
}
