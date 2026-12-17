/**
 * Optional store announcement from the settings (`announcement` in `GET /settings/public`). Renders
 * nothing when the admin has not set one. Server component, no client JavaScript.
 */
export function AnnouncementBar({ text }: { text: string | null }) {
  const message = text?.trim();
  if (!message) return null;
  return (
    <div className="px-3 pt-2 sm:px-[5%]">
      <p className="rounded-xl bg-brand px-4 py-2 text-center text-[13px] font-semibold text-white">
        {message}
      </p>
    </div>
  );
}
