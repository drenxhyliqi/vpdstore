import { Banknote, Mail, MapPin, Phone, Truck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { SocialIcon, type SocialNetwork } from "@/components/ui/social-icon";
import { OpenWishlistLink } from "@/components/wishlist/header-wishlist";
import { footerGroups, type NavCategory, type StoreInfo } from "@/lib/site";

// The wishlist is a drawer, not a page.
const WISHLIST_HREF = "#lista-e-deshirave";

const LINK = "text-[14px] text-white/65 transition-colors hover:text-white";
const HEADING =
  "mb-4 text-[11.5px] font-semibold tracking-[0.08em] text-white/45 uppercase";

type SettingsNetwork = keyof StoreInfo["socials"] & SocialNetwork;

const SOCIAL_LABELS: Record<SettingsNetwork, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
};
const SOCIAL_NETWORKS = Object.keys(SOCIAL_LABELS) as SettingsNetwork[];

/** Only absolute https links from the settings become social buttons. */
const isHttpsUrl = (v: string | null): v is string =>
  !!v && /^https:\/\/\S+$/i.test(v);

/**
 * Floating dark card with the same 5% gutters as the header and sections. Server component;
 * `categories` and `store` come from the shop layout's cached API calls. Email, delivery text and
 * social links render only when the admin has set them.
 */
export function SiteFooter({
  categories,
  store,
}: {
  categories: NavCategory[];
  store: StoreInfo;
}) {
  const socials = SOCIAL_NETWORKS.flatMap((network) => {
    const href = store.socials[network];
    return isHttpsUrl(href) ? [{ network, href }] : [];
  });
  const groups = [
    {
      title: "Kategoritë",
      links: categories.map((c) => ({
        label: c.label,
        href: `/kategoria/${c.slug}`,
      })),
    },
    ...footerGroups,
  ];

  return (
    <footer className="mt-14 px-3 pb-3 sm:mt-20 sm:px-[5%] sm:pb-[2vw]">
      <div className="rounded-xl bg-ink text-white">
        <div className="grid gap-10 p-6 sm:p-10 lg:grid-cols-[1.3fr_2.7fr] lg:gap-16 lg:p-14">
          <div className="grid content-start gap-5">
            <Link
              href="/"
              aria-label="VPD Store – Kryefaqja"
              className="w-fit rounded-lg"
            >
              <Image
                src="/logo-white.png"
                alt="VPD Store"
                width={560}
                height={162}
                unoptimized
                className="h-11 w-auto sm:h-12"
              />
            </Link>
            <p className="max-w-[36ch] text-[14.5px] leading-relaxed text-white/65">
              Aksesorë për shtëpinë, kuzhinën dhe kujdesin personal. Porositni
              online dhe paguani në dorëzim.
            </p>
            <ul className="grid gap-3 text-[14px]">
              <li>
                <a
                  href={`tel:${store.phone.replace(/\s/g, "")}`}
                  className="inline-flex items-center gap-3 font-semibold transition-colors hover:text-brand"
                >
                  <span className="grid size-9 place-items-center rounded-full bg-white/10">
                    <Phone className="size-4" aria-hidden />
                  </span>
                  {store.phone}
                </a>
              </li>
              {store.email && (
                <li>
                  <a
                    href={`mailto:${store.email}`}
                    className="inline-flex items-center gap-3 font-semibold transition-colors hover:text-brand"
                  >
                    <span className="grid size-9 place-items-center rounded-full bg-white/10">
                      <Mail className="size-4" aria-hidden />
                    </span>
                    {store.email}
                  </a>
                </li>
              )}
              <li className="inline-flex items-center gap-3 text-white/80">
                <span className="grid size-9 place-items-center rounded-full bg-white/10">
                  <MapPin className="size-4" aria-hidden />
                </span>
                {store.address}
              </li>
              {store.deliveryTimeText && (
                <li className="inline-flex items-center gap-3 text-white/80">
                  <span className="grid size-9 place-items-center rounded-full bg-white/10">
                    <Truck className="size-4" aria-hidden />
                  </span>
                  {store.deliveryTimeText}
                </li>
              )}
            </ul>
            {socials.length > 0 && (
              <ul className="flex gap-2" aria-label="Rrjetet sociale">
                {socials.map((s) => (
                  <li key={s.network}>
                    <a
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={SOCIAL_LABELS[s.network]}
                      className="grid size-9 place-items-center rounded-full bg-white/10 transition-colors hover:bg-brand"
                    >
                      <SocialIcon network={s.network} className="size-4" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <nav
            aria-label="Lidhjet e faqes"
            className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4"
          >
            {groups.map((g) => (
              <div key={g.title}>
                <h2 className={HEADING}>{g.title}</h2>
                <ul className="grid gap-2.5">
                  {g.links.map((l) => (
                    <li key={l.href}>
                      {l.href === WISHLIST_HREF ? (
                        <OpenWishlistLink className={LINK}>
                          {l.label}
                        </OpenWishlistLink>
                      ) : (
                        <Link href={l.href} className={LINK}>
                          {l.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-3 border-t border-white/10 px-6 py-5 text-[13px] text-white/50 sm:flex-row sm:items-center sm:justify-between sm:px-10 lg:px-14">
          <p>
            © {new Date().getFullYear()} VPD Store. Të gjitha të drejtat e
            rezervuara.
          </p>
          <p className="inline-flex items-center gap-2 font-medium text-white/70">
            <Banknote className="size-4 text-brand" aria-hidden />
            Pagesë në dorëzim në tërë Kosovën
          </p>
        </div>
      </div>
    </footer>
  );
}
