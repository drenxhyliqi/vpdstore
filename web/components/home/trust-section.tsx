import {
  BadgeCheck,
  Banknote,
  PhoneCall,
  Truck,
  type LucideIcon,
} from "lucide-react";

type Item = { icon: LucideIcon; title: string; text: string };

// Promises the shop can keep today (cash on delivery, no account, phone confirmation). No delivery-time claims.
const items = (phone: string): Item[] => [
  {
    icon: Banknote,
    title: "Pagesë në dorëzim",
    text: "Paguani me para në dorë kur t’ju arrijë porosia.",
  },
  {
    icon: Truck,
    title: "Dërgesë në tërë Kosovën",
    text: "Porosinë jua sjellim te dera e shtëpisë.",
  },
  {
    icon: BadgeCheck,
    title: "Pa llogari, pa kartelë",
    text: "Porositni shpejt, pa u regjistruar.",
  },
  {
    icon: PhoneCall,
    title: "Ju telefonojmë për konfirmim",
    text: `Për çdo pyetje na thirrni në ${phone}.`,
  },
];

/** `phone` comes from `getPublicSettings()` in the server page that renders this. */
export function TrustSection({ phone }: { phone: string }) {
  return (
    <section
      aria-label="Pse të blini te VPD Store"
      className="mt-10 px-3 sm:mt-14 sm:px-[5%]"
    >
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
        {items(phone).map(({ icon: Icon, title, text }) => (
          <li
            key={title}
            className="group/trust flex flex-col gap-3 rounded-xl bg-white p-4 shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)] sm:flex-row sm:items-center sm:gap-4 sm:p-5"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand/10 text-brand transition-colors duration-300 group-hover/trust:bg-brand group-hover/trust:text-white sm:size-12">
              <Icon className="size-[22px]" strokeWidth={1.75} aria-hidden />
            </span>
            <span className="grid gap-0.5">
              <span className="text-[14px] leading-snug font-semibold text-ink sm:text-[15px]">
                {title}
              </span>
              <span className="text-[12.5px] leading-snug text-neutral-500 sm:text-[13.5px]">
                {text}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
