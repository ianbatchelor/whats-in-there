"use client";

import { useRouter } from "next/navigation";
import { IconChevronLeft } from "@/components/ui/icons";

/** Back to wherever the person came from (the Household screen in the app), or home. Looks like the "‹ Lists" links on the app's pages. */
export function BackLink() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="-ml-1 flex min-h-11 items-center gap-1 text-[15px] font-semibold text-leaf"
      onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
    >
      <IconChevronLeft className="size-4" />
      Back
    </button>
  );
}
