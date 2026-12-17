import { CartDrawer } from "@/components/cart/cart-drawer";
import { CartHydrator } from "@/components/cart/cart-hydrator";
import { AnnouncementBar } from "@/components/layout/announcement-bar";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { StoreSettingsProvider } from "@/components/layout/store-settings";
import { WishlistDrawer } from "@/components/wishlist/wishlist-drawer";
import { getCategories, getPublicSettings } from "@/lib/api/server";

/**
 * Shop chrome. Categories and store settings come from the cached server fetchers (ISR, tags
 * `categories` and `settings`, React `cache`), so pages that need them too share the same call.
 */
export default async function ShopLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [categories, store] = await Promise.all([
    getCategories(),
    getPublicSettings(),
  ]);

  // Only what the cart and checkout need goes to the client.
  const settings = {
    phone: store.phone,
    deliveryFeeCents: store.deliveryFeeCents,
    freeDeliveryThresholdCents: store.freeDeliveryThresholdCents,
    deliveryCities: store.deliveryCities,
  };

  return (
    <StoreSettingsProvider value={settings}>
      <AnnouncementBar text={store.announcement} />
      <SiteHeader categories={categories} store={store} />
      {children}
      <SiteFooter categories={categories} store={store} />
      <CartHydrator />
      <CartDrawer />
      <WishlistDrawer />
    </StoreSettingsProvider>
  );
}
