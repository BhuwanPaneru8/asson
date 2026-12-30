"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { AuthPanel } from "@/components/account/auth-panel";
import { Heart, Menu, ShoppingBag, User, ChevronLeft, ChevronRight, Package, LifeBuoy, MessageCircle, Smartphone } from "lucide-react";
import { whatsappUrl } from "@/lib/config";
import { Sheet } from "@/components/ui/sheet";
import { useShop } from "./shop-provider";
import { InstallAppButton } from "./app-install";
import { useT } from "./i18n-provider";
import type { NavCollection, NavItem } from "./mega-nav";

export function HeaderActions({ google = false, support }: { google?: boolean; support: { phone: string; whatsapp: string } }) {
  const { cart, user, openCart, wishlist } = useShop();
  const { t } = useT();
  const pathname = usePathname();
  const [signIn, setSignIn] = useState(false);
  return (
    <div className="flex items-center">
      {user ? (
        <Link href="/account" className="hidden p-2.5 hover:bg-cloud sm:inline-flex" aria-label={t("nav.account")}>
          <User className="h-[21px] w-[21px]" strokeWidth={1.6} />
        </Link>
      ) : (
        // signed out: sign in from a side panel, without leaving the page (a link to /login until the page is ready)
        <a href={`/login?next=${encodeURIComponent(pathname)}`} onClick={(e) => { e.preventDefault(); setSignIn(true); }} role="button" className="hidden p-2.5 hover:bg-cloud sm:inline-flex" aria-label={t("nav.signInOrCreate")}>
          <User className="h-[21px] w-[21px]" strokeWidth={1.6} />
        </a>
      )}
      <Sheet open={signIn} onClose={() => setSignIn(false)} side="right" title={t("nav.signIn")}>
        <div className="p-6">
          <p className="mb-6 text-[14.5px] text-muted">{t("auth.loginBody")}</p>
          <AuthPanel next={pathname.startsWith("/login") || pathname.startsWith("/register") ? "/account" : pathname} google={google} support={support} />
        </div>
      </Sheet>
      <Link href={user ? "/account/wishlist" : "/saved"} className="relative hidden p-2.5 hover:bg-cloud sm:inline-flex" aria-label={t("nav.wishlist")}>
        <Heart className="h-[21px] w-[21px]" strokeWidth={1.6} />
        {wishlist.size > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent" />}
      </Link>
      <button onClick={openCart} className="relative p-3 hover:bg-cloud" aria-label={t("nav.bag", { n: cart.count })}>
        <ShoppingBag className="h-[21px] w-[21px]" strokeWidth={1.6} />
        {cart.count > 0 && (
          <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ink px-1 text-[10.5px] font-semibold text-white">
            {cart.count > 99 ? "99+" : cart.count}
          </span>
        )}
      </button>
    </div>
  );
}

export function MobileNavButton({ nav, collections, hasSale = true, hasLooks = false }: { nav: NavItem[]; collections: NavCollection[]; hasSale?: boolean; hasLooks?: boolean }) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<string | null>(null);
  const { user } = useShop();
  const { t } = useT();
  const close = () => { setOpen(false); setSection(null); };
  const current = nav.find((n) => n.slug === section);

  return (
    <>
      <button className="-ml-2 p-2 lg:hidden" onClick={() => setOpen(true)} aria-label={t("nav.openMenu")}>
        <Menu className="h-6 w-6" strokeWidth={1.6} />
      </button>
      <Sheet open={open} onClose={close} side="left" title={current ? <button onClick={() => setSection(null)} className="-ml-1 flex items-center gap-1 text-muted hover:text-ink"><ChevronLeft className="h-5 w-5" strokeWidth={1.6} aria-hidden />{t("nav.back")}</button> : t("nav.menu")}>
        {!current ? (
          <div className="flex flex-col">
            {nav.map((n) => (
              <button key={n.slug} onClick={() => setSection(n.slug)} className="flex items-center justify-between border-b border-line px-5 py-4 text-left text-[17px] font-medium">
                {n.name} <ChevronRight className="h-5 w-5 text-muted" strokeWidth={1.6} aria-hidden />
              </button>
            ))}
            <Link onClick={close} href="/shop?sort=new" className="border-b border-line px-5 py-4 text-[17px] font-medium">{t("nav.newIn")}</Link>
            {hasLooks && <Link onClick={close} href="/lookbook" className="border-b border-line px-5 py-4 text-[17px] font-medium">{t("nav.lookbook")}</Link>}
            {hasSale && <Link onClick={close} href="/shop?sale=1" className="border-b border-line px-5 py-4 text-[17px] font-medium text-accent">{t("nav.sale")}</Link>}
            <div className="px-5 py-6">
              <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">{t("nav.collections")}</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                {collections.map((c) => <Link key={c.slug} onClick={close} href={`/collections/${c.slug}`} className="text-[15px] text-ink-soft">{c.name}</Link>)}
              </div>
            </div>
            <div className="mt-auto border-t border-line px-5 py-4 text-[15px] [&_a]:min-h-11">
              <Link onClick={close} href={user ? "/account" : "/login"} className="flex items-center gap-3"><User className="h-5 w-5" strokeWidth={1.6} /> {user ? t("nav.hi", { name: user.name.split(" ")[0] }) : t("nav.signInOrCreate")}</Link>
              <Link onClick={close} href={user ? "/account/wishlist" : "/saved"} className="flex items-center gap-3"><Heart className="h-5 w-5" strokeWidth={1.6} /> {t("nav.wishlist")}</Link>
              <Link onClick={close} href="/track" className="flex items-center gap-3"><Package className="h-5 w-5" strokeWidth={1.6} /> {t("nav.track")}</Link>
              <Link onClick={close} href="/help" className="flex items-center gap-3"><LifeBuoy className="h-5 w-5" strokeWidth={1.6} /> {t("nav.help")}</Link>
              <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3"><MessageCircle className="h-5 w-5" strokeWidth={1.6} /> {t("nav.whatsapp")}</a>
              <InstallAppButton className="flex min-h-11 items-center gap-3"><Smartphone className="h-5 w-5" strokeWidth={1.6} aria-hidden /></InstallAppButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-col">
            <Link onClick={close} href={`/c/${current.slug}`} className="border-b border-line px-5 py-4 text-[17px] font-semibold">{t("nav.allOf", { name: current.name })}</Link>
            {current.children.map((c) => (
              <Link key={c.slug} onClick={close} href={`/c/${c.slug}`} className="border-b border-line px-5 py-4 text-[16px]">{c.name}</Link>
            ))}
            <Link onClick={close} href={`/c/${current.slug}?sort=new`} className="border-b border-line px-5 py-4 text-[16px] text-muted">{t("nav.newArrivals")}</Link>
            {hasSale && <Link onClick={close} href={`/c/${current.slug}?sale=1`} className="border-b border-line px-5 py-4 text-[16px] text-accent">{t("nav.sale")}</Link>}
          </div>
        )}
      </Sheet>
    </>
  );
}
