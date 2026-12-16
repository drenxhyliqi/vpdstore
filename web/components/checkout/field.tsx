import { CircleAlert } from "lucide-react";

import { cn } from "@/lib/utils";

export const CONTROL =
  "w-full rounded-xl border border-black/[.12] bg-white px-4 text-[16px] text-ink transition-[border-color,box-shadow] outline-none placeholder:text-neutral-400 focus:border-ink focus:shadow-[0_0_0_3px_rgba(26,26,26,.08)] aria-[invalid=true]:border-brand aria-[invalid=true]:focus:shadow-[0_0_0_3px_rgba(225,18,24,.12)]";

/** Label + control + hint/error, wired with ids for screen readers. 16px text stops iOS zoom. */
export function Field({
  id,
  label,
  optional,
  hint,
  error,
  children,
  className,
}: {
  id: string;
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <label htmlFor={id} className="text-[14px] font-semibold text-ink">
        {label}
        {optional && (
          <span className="ml-1.5 font-normal text-neutral-400">
            (opsionale)
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="flex items-center gap-1.5 text-[13px] font-medium text-brand"
        >
          <CircleAlert className="size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-[13px] text-neutral-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** aria props for a control inside <Field>. */
export const describe = (id: string, error?: string, hint?: boolean) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined,
});
