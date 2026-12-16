import { SocialIcon, type SocialNetwork } from "@/components/ui/social-icon";

/**
 * Share buttons as brand icons (no third-party scripts). Each icon takes its brand colour on hover.
 * The absolute URL is built from NEXT_PUBLIC_SITE_URL.
 */
export function ShareLinks({ path, title }: { path: string; title: string }) {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const url = encodeURIComponent(`${base}${path}`);
  const text = encodeURIComponent(title);
  const links: {
    network: SocialNetwork;
    name: string;
    href: string;
    hover: string;
  }[] = [
    {
      network: "facebook",
      name: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${url}`,
      hover: "hover:text-[#0866FF]",
    },
    {
      network: "whatsapp",
      name: "WhatsApp",
      href: `https://wa.me/?text=${text}%20${url}`,
      hover: "hover:text-[#25D366]",
    },
    {
      network: "viber",
      name: "Viber",
      href: `viber://forward?text=${text}%20${url}`,
      hover: "hover:text-[#7360F2]",
    },
    {
      network: "x",
      name: "X",
      href: `https://x.com/intent/post?url=${url}&text=${text}`,
      hover: "hover:text-black",
    },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-[14px] font-semibold text-ink">
        Shpërndaje:
      </span>
      {links.map((l) => (
        <a
          key={l.network}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Shpërndaje në ${l.name}`}
          title={l.name}
          className={`grid size-10 place-items-center rounded-full bg-white text-neutral-600 shadow-[inset_0_0_0_1px_rgba(26,26,26,.08)] transition-[color,transform] duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${l.hover}`}
        >
          <SocialIcon network={l.network} className="size-[18px]" />
        </a>
      ))}
    </div>
  );
}
