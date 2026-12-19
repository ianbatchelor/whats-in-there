"use client";

import { useId } from "react";
import { REPEAT_CHOICES, type Repeat } from "@/lib/domain/jobs";

/** "Just once", "Every week", "Every autumn", "Every March": when a job comes round. */
export function RepeatPicker({ value, onChange, hint }: { value: Repeat | null; onChange: (r: Repeat | null) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="font-display text-sm font-bold">
        When
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onChange((e.target.value || null) as Repeat | null)}
        className="min-h-12 w-full rounded-2xl border border-line bg-card px-4 text-base text-fg focus:border-leaf focus:ring-4 focus:ring-leaf/15 focus:outline-none"
      >
        {REPEAT_CHOICES.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <p className="text-sm text-mute">
        {hint ?? "A repeating job comes back by itself after it's ticked off: the next day, week or month, or in its season each year."}
      </p>
    </div>
  );
}
