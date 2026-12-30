"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, House, LayoutGrid, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { useShop } from "./shop-provider";
import { useT } from "./i18n-provider";

/** Pages with their own bar at the bottom (Add to bag, Check out), or a form to finish: this one stays away. */
const OWN_BAR = /^\/(p|cart|checkout|pay|login|register|reset)(\/|$)/;

/** Phones: the four places people go back to, in reach of a thumb. The bag stays at the top, on every page. */
export function ShopBar() {
  const path = usePathname();
  const { user, wishlist } = useShop();
  const { t } = useT();
  // product and bag: room under the footer, so their own bar never covers its last lines
  if (OWN_BAR.test(path)) return /^\/(p|cart)(\/|$)/.test(path) ? <div className="h-[calc(4.75rem+env(safe-area-inset-bottom))] md:hidden" aria-hidden /> : null;
  const items = [
    { href: "/", label: t("cat.home"), icon: House, on: path === "/" },
    { href: "/shop", label: t("footer.shop"), icon: LayoutGrid, on: /^\/(shop|c|collections)(\/|$)/.test(path) },
    { href: user ? "/account/wishlist" : "/saved", label: t("nav.wishlist"), icon: Heart, on: path === "/account/wishlist" || path === "/saved", dot: wishlist.size > 0 },
    { href: user ? "/account" : "/login?next=%2Faccount", label: user ? t("footer.account") : t("nav.signIn"), icon: User, on: path.startsWith("/account") && path !== "/account/wishlist" },
  ];
  return (
    <>
      <div className="h-[calc(3.75rem+env(safe-area-inset-bottom))] md:hidden" aria-hidden />
      <nav aria-label={t("nav.quick")} className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(3.75rem+env(safe-area-inset-bottom))] border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:hidden">
        {items.map(({ href, label, icon: Icon, on, dot }) => (
          <Link key={label} href={href} aria-current={on ? "page" : undefined} className={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11.5px]", on ? "font-medium text-ink" : "text-muted")}>
            <span className="relative">
              <Icon className="h-[21px] w-[21px]" strokeWidth={on ? 1.9 : 1.6} aria-hidden />
              {dot && <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-accent" />}
            </span>
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
