import React from "react";

/**
 * Architectural background canvas for NAYORA.
 * Renders an ultra-restrained paper grain stipple and architectural contour
 * pathway motif representing connected access routes — with zero distracting
 * glowing circles, blobs, or heavy gradients.
 */
export function NayoraBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      <svg
        className="h-full w-full"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 1440 900"
      >
        <defs>
          {/* Delicate Tactile Paper Micro-Grain Pattern */}
          <pattern
            id="nayora-paper-grain"
            width="72"
            height="72"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="11" cy="17" r="0.65" fill="var(--ny-grain-dot)" />
            <circle cx="43" cy="9" r="0.55" fill="var(--ny-grain-dot)" />
            <circle cx="29" cy="41" r="0.7" fill="var(--ny-grain-dot)" />
            <circle cx="61" cy="34" r="0.55" fill="var(--ny-grain-dot)" />
            <circle cx="19" cy="63" r="0.6" fill="var(--ny-grain-dot)" />
            <circle cx="53" cy="59" r="0.65" fill="var(--ny-grain-dot)" />
            <path
              d="M36 0 V3 M36 69 V72 M0 36 H3 M69 36 H72"
              stroke="var(--ny-grain-tick)"
              strokeWidth="0.6"
            />
          </pattern>
        </defs>

        {/* Subtle Paper Surface Layer */}
        <rect width="1440" height="900" fill="url(#nayora-paper-grain)" />

        {/* Architectural Contour Lines & Connected Pathway Motif */}
        <g fill="none" strokeLinecap="round">
          {/* Sweeping primary pathway contour from lower-left toward upper-right */}
          <path
            d="M-60 760 C 260 710, 440 480, 790 360 C 1040 274, 1240 165, 1510 50"
            stroke="var(--ny-pathway-primary)"
            strokeWidth="1.1"
          />
          <path
            d="M-40 820 C 310 760, 520 535, 860 412 C 1105 324, 1295 218, 1520 115"
            stroke="var(--ny-pathway-secondary)"
            strokeWidth="0.9"
            strokeDasharray="5 7"
          />
          {/* Parallel architectural drafting contour arcs */}
          <path
            d="M140 930 C 440 770, 680 610, 1020 495 C 1220 428, 1360 355, 1500 285"
            stroke="var(--ny-pathway-primary)"
            strokeWidth="0.8"
          />
          <path
            d="M-80 280 C 190 250, 390 175, 630 80 C 760 28, 860 -15, 960 -50"
            stroke="var(--ny-pathway-secondary)"
            strokeWidth="0.85"
          />
          {/* Fine architectural latitude reference hairlines */}
          <line
            x1="0"
            y1="215"
            x2="1440"
            y2="215"
            stroke="var(--ny-contour-grid)"
            strokeWidth="0.6"
          />
          <line
            x1="0"
            y1="615"
            x2="1440"
            y2="615"
            stroke="var(--ny-contour-grid)"
            strokeWidth="0.6"
          />
          <line
            x1="360"
            y1="0"
            x2="360"
            y2="900"
            stroke="var(--ny-contour-grid)"
            strokeWidth="0.6"
          />
          <line
            x1="1080"
            y1="0"
            x2="1080"
            y2="900"
            stroke="var(--ny-contour-grid)"
            strokeWidth="0.6"
          />

          {/* Restrained Pathway Milestone Nodes */}
          <g>
            <circle
              cx="360"
              cy="538"
              r="3.5"
              fill="var(--ny-bg)"
              stroke="var(--ny-pathway-node)"
              strokeWidth="1.2"
            />
            <circle
              cx="790"
              cy="360"
              r="4"
              fill="var(--ny-bg)"
              stroke="var(--ny-pathway-brass)"
              strokeWidth="1.3"
            />
            <circle
              cx="1080"
              cy="251"
              r="3.2"
              fill="var(--ny-bg)"
              stroke="var(--ny-pathway-node)"
              strokeWidth="1.1"
            />
          </g>
        </g>
      </svg>
    </div>
  );
}
