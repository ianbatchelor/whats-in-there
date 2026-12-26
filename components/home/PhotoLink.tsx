"use client";

import { useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { openPlace } from "@/lib/viewTransition";

/** A place card's link: its photo (marked data-photo) grows into the place page as it opens. */
export function PhotoLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLAnchorElement>(null);
  return (
    <Link ref={ref} href={href} className={className} onClick={(e) => href.startsWith("/place/?") && openPlace(e, ref.current?.querySelector("[data-photo]"), () => router.push(href))}>
      {children}
    </Link>
  );
}
