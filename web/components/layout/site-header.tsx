import { Phone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import type { NavCategory, StoreInfo } from "@/lib/site";

import { CategoriesMenu } from "./categories-menu";
import { HeaderActions } from "./header-actions";
import { MobileMenu } from "./mobile-menu";
import { NavTabs } from "./nav-tabs";
import { SearchForm } from "./search-form";

/** Server component; `categories` and `store` come from the shop layout's cached API calls. */
export function SiteHeader({
  categories,
  store,
}: {
  categories: NavCategory[];
  store: StoreInfo;
}) {
  return (
    <header className="sticky top-0 z-40 px-3 pt-[0.5svh] pb-3 sm:px-[5%] sm:pt-[2svh]">
      <div className="rounded-xl bg-white shadow-[0_18px_40px_-28px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)]">
        {/* Same 1fr | auto | 1fr grid as the links row, so the search bar and the links share the page centre. */}
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2.5 p-2.5 md:grid-cols-[1fr_auto_1fr] md:gap-x-6 md:px-4 md:py-3">
          <Link
            href="/"
            aria-label="VPD Store – Kryefaqja"
            className="justify-self-start rounded-lg"
          >
            <Image
              src="/logo-icon.png"
              alt="VPD Store"
              width={320}
              height={260}
              priority
              unoptimized
              className="h-9 w-auto md:h-10"
            />
          </Link>
          <SearchForm
            categories={categories}
            className="col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1 md:w-[clamp(320px,40vw,560px)]" />
          {/* Cart is live (client store); wishlist count lands with the wishlist store. */}
          <div className="col-start-2 row-start-1 flex items-center gap-1.5 justify-self-end md:col-start-3">
            <HeaderActions />
            <MobileMenu categories={categories} phone={store.phone} />
          </div>
        </div>
        <div className="hidden grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-black/[.06] px-4 py-2 md:grid">
          <div className="justify-self-start">
            <CategoriesMenu categories={categories} />
          </div>
          <NavTabs />
          <a
            href={`tel:${store.phone.replace(/\s/g, "")}`}
            className="hidden items-center gap-2 justify-self-end rounded-full px-3 py-2 text-[13px] font-semibold text-neutral-600 transition-colors hover:bg-black/5 hover:text-ink lg:flex"
          >
            <Phone className="size-3.5 text-brand" aria-hidden />
            {store.phone}
          </a>
        </div>
      </div>
    </header>
  );
}
