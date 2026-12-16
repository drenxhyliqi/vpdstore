import {
  CookingPot,
  Flower2,
  HeartPulse,
  Plug,
  Sofa,
  Sparkles,
  type LucideProps,
} from "lucide-react";

import type { CategoryIcon as Name } from "@/lib/site";

const ICONS = {
  kitchen: CookingPot,
  home: Sofa,
  garden: Flower2,
  decor: Sparkles,
  care: HeartPulse,
  appliances: Plug,
};

export function CategoryIcon({ name, ...props }: { name: Name } & LucideProps) {
  const Icon = ICONS[name];
  return <Icon aria-hidden {...props} />;
}
