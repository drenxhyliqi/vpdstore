import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

// Corbel-style pill buttons in VPD colours: 40px pills, semibold, calm colour transitions.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center gap-[7px] rounded-full font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:pointer-events-none disabled:opacity-50 aria-invalid:shadow-[inset_0_0_0_1.5px_var(--color-brand-deep)] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Main action ("Shto në shportë", "Konfirmo porosinë"): solid brand red.
        default: "bg-brand text-white hover:bg-brand-deep aria-expanded:bg-brand-deep",
        // Corbel's glass button: white pill with a hairline.
        outline:
          "bg-white/80 text-ink shadow-[inset_0_0_0_1px_rgba(26,26,26,.16)] hover:bg-white aria-expanded:bg-white",
        secondary: "bg-surface text-ink hover:bg-black/8 aria-expanded:bg-black/8",
        // Corbel's ink button: near-black pill, for admin primary actions.
        ink: "bg-ink text-white hover:bg-[color-mix(in_srgb,var(--color-ink)_84%,var(--color-brand))]",
        ghost: "text-neutral-600 hover:bg-black/5 hover:text-ink aria-expanded:bg-black/5 aria-expanded:text-ink",
        destructive: "bg-brand-deep/10 text-brand-deep hover:bg-brand-deep/15",
        link: "rounded-none text-brand underline-offset-[3px] hover:underline",
      },
      size: {
        default: "h-10 px-4 text-[13.5px]",
        sm: "h-[34px] px-[13px] text-[12.5px]",
        xs: "h-7 gap-1 px-[11px] text-xs [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-12 px-6 text-[15px] [&_svg:not([class*='size-'])]:size-[18px]",
        icon: "size-10",
        "icon-sm": "size-[34px]",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-12 [&_svg:not([class*='size-'])]:size-[18px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
