/**
 * The same quiet card for every empty list: an icon, one short line on what to do next, and at
 * most one action.
 */
export function EmptyNote({
  Icon,
  art,
  children,
  action,
}: {
  Icon: (p: { className?: string }) => React.ReactNode;
  /** One of the pictures in public/empty, shown in place of the icon. */
  art?: EmptyPicture;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3.5 rounded-[var(--radius-card)] border border-dashed border-line bg-card/60 px-4 py-4">
      {art ? (
        <EmptyArt name={art} className="size-16" />
      ) : (
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sage text-forest" aria-hidden="true">
          <Icon className="size-5" />
        </span>
      )}
      <div className="min-w-0 flex-1 text-[14.5px] leading-snug text-mute">{children}</div>
      {action}
    </div>
  );
}

/** Pictures for empty screens, cut from ian's set (public/empty). Decoration only: the words beside them say it all. */
export type EmptyPicture = "no-places-yet" | "no-present-ideas" | "nothing-found" | "all-done" | "empty-place" | "nothing-to-buy";

export function EmptyArt({ name, className = "size-16" }: { name: EmptyPicture; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/empty/${name}.webp`}
      alt=""
      aria-hidden="true"
      width={192}
      height={192}
      decoding="async"
      className={`shrink-0 object-contain drop-shadow-[0_3px_4px_rgba(40,30,15,0.16)] ${className}`}
    />
  );
}
