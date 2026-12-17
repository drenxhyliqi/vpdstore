"use client";

import { createContext, useContext } from "react";

/** The admin-editable values the cart and checkout need, from `GET /settings/public`. */
export type StoreSettings = {
  phone: string;
  deliveryFeeCents: number;
  freeDeliveryThresholdCents: number;
  deliveryCities: string[];
};

const StoreSettingsContext = createContext<StoreSettings | null>(null);

/**
 * Fed by the shop layout's existing cached `getPublicSettings()` call (ISR, tag `settings`), so the
 * cart drawer, cart page and checkout share one copy without an extra request or prop chains.
 */
export function StoreSettingsProvider({
  value,
  children,
}: {
  value: StoreSettings;
  children: React.ReactNode;
}) {
  return (
    <StoreSettingsContext.Provider value={value}>
      {children}
    </StoreSettingsContext.Provider>
  );
}

export function useStoreSettings(): StoreSettings {
  const value = useContext(StoreSettingsContext);
  if (!value) throw new Error("useStoreSettings needs <StoreSettingsProvider>");
  return value;
}

/** Delivery rules in the shape `deliveryFor` / `cartTotals` take. */
export function useDeliveryRules() {
  const s = useStoreSettings();
  return {
    feeCents: s.deliveryFeeCents,
    thresholdCents: s.freeDeliveryThresholdCents,
  };
}
