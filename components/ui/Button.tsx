import type { ButtonHTMLAttributes } from "react";
import { Spinner } from "./Spinner";

type Variant = "go" | "gold" | "ghost" | "ink" | "quiet" | "danger";

export const buttonStyles: Record<Variant, string> = {
  go: "bg-go text-on-go shadow-[0_8px_20px_-12px_rgba(24,63,50,0.8)]",
  gold: "bg-tape text-on-tape shadow-[0_8px_20px_-12px_rgba(196,140,30,0.9)]",
  ghost: "bg-card text-fg ring-1 ring-inset ring-line",
  ink: "bg-fg text-bg",
  quiet: "bg-transparent text-leaf",
  danger: "bg-transparent text-warn",
};

export const buttonBase =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-btn)] px-5 font-display text-[15px] font-bold whitespace-nowrap transition active:scale-[0.98] disabled:opacity-55";

/** A solid button that isn't ready yet: flat, grey and readable, rather than a faded colour. */
export const buttonDisabled = "bg-sunk text-mute shadow-none ring-1 ring-inset ring-line disabled:opacity-100";

export function Button({
  variant = "go",
  busy = false,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  // A solid button that can't be pressed yet (nothing typed) goes flat and grey, so it doesn't look
  // pressable; while busy it keeps its colour and shows the spinner instead.
  const flat = disabled && !busy && (variant === "go" || variant === "gold" || variant === "ink");
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${buttonBase} ${flat ? buttonDisabled : buttonStyles[variant]} ${className}`}
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}
