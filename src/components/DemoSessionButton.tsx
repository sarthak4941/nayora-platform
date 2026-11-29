"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Play } from "lucide-react";
import { useSession } from "./SessionProvider";

export function DemoSessionButton({
  label = "Launch Pre-Filled Demo Student",
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const { activateDemoAccount } = useSession();
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    setBusy(true);
    try {
      const ok = await activateDemoAccount();
      if (ok) {
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      className={`inline-flex items-center gap-2 rounded-lg border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--ny-gold-text)] transition-colors hover:opacity-90 disabled:opacity-60 ${className}`}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Play className="h-4 w-4" />
      )}
      <span>{label}</span>
    </button>
  );
}
