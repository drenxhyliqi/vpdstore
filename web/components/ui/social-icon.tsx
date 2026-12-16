import {
  siFacebook,
  siInstagram,
  siTiktok,
  siViber,
  siWhatsapp,
  siX,
} from "simple-icons";

/** Official brand marks (simple-icons, CC0). Imported one by one so only these few paths ship. */
export const socialIcons = {
  facebook: siFacebook,
  instagram: siInstagram,
  tiktok: siTiktok,
  whatsapp: siWhatsapp,
  viber: siViber,
  x: siX,
} as const;

export type SocialNetwork = keyof typeof socialIcons;

export function SocialIcon({
  network,
  className,
}: {
  network: SocialNetwork;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      focusable="false"
      className={className}
    >
      <path d={socialIcons[network].path} />
    </svg>
  );
}
