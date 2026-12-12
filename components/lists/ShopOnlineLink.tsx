"use client";

import Link from "next/link";
import { IconBasket, IconChevronRight } from "@/components/ui/icons";
import { useShopStore } from "@/lib/hooks/useShopStore";

/** From a list to its online-shop walk-through: one tap per item opens the supermarket's own app on it. */
export function ShopOnlineLink({ href }: { href: string }) {
  const [store] = useShopStore();
  return (
    <Link
      href={href}
      className="flex min-h-14 items-center gap-3 rounded-[var(--radius-card)] border border-line bg-card px-4 py-2.5 shadow-[var(--shadow-card)] hover:border-leaf"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sage/20 text-forest" aria-hidden="true">
        <IconBasket className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-display text-[15.5px] font-bold text-fg">Shop it at {store.name}</span>
        <span className="text-[13.5px] text-mute">Opens each item in {store.id === "asda" ? "the Asda website" : `the ${store.name} app`}, and ticks it off here</span>
      </span>
      <IconChevronRight className="size-5 shrink-0 text-mute" />
    </Link>
  );
}
