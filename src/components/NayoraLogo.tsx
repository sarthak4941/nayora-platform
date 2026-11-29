import React from "react";

interface NayoraLogoProps {
  showWordmark?: boolean;
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Official NAYORA geometric N monogram with warm amber bridge accent.
 * Preserves the exact brand SVG strokes (#42E3CE teal N + #F5B85B amber bridge)
 * while adapting the surrounding frame & wordmark cleanly across Dark Premium, Light, and Cream Yellow themes.
 */
export function NayoraLogo({
  showWordmark = true,
  showTagline = false,
  size = "md",
  className = "",
}: NayoraLogoProps) {
  const iconSize = size === "sm" ? 26 : size === "lg" ? 42 : 32;
  const textClass =
    size === "sm"
      ? "text-base tracking-[0.11em]"
      : size === "lg"
        ? "text-2xl tracking-[0.12em]"
        : "text-lg tracking-[0.11em]";

  return (
    <span className={`inline-flex items-center gap-3 select-none ${className}`}>
      <span className="nayora-logo-frame inline-flex items-center justify-center shrink-0">
        <svg
          width={iconSize}
          height={iconSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="shrink-0"
        >
          {/* Primary Electric Teal N Monogram */}
          <path
            d="M11 38V11.8C11 10.7 12.3 10.2 13.1 11L35.4 36.6C36.1 37.4 37.4 36.9 37.4 35.8V10.5"
            stroke="#42E3CE"
            strokeWidth="4.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Warm Amber Bridge Slash across bottom-right intersection */}
          <path
            d="M28.8 39.2L39.6 28.4"
            stroke="#F5B85B"
            strokeWidth="4.6"
            strokeLinecap="round"
          />
        </svg>
      </span>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={`font-display font-semibold uppercase text-[var(--ny-text)] ${textClass}`}
          >
            NAYORA
          </span>
          {showTagline && (
            <span className="mt-1 text-[10px] font-medium tracking-[0.22em] uppercase text-[var(--ny-text-muted)]">
              Intelligent Opportunity Access
            </span>
          )}
        </span>
      )}
    </span>
  );
}
