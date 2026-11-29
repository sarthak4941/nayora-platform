import React from "react";
import { HelpCircle } from "lucide-react";
import { HelpFeedbackClient } from "@/components/HelpFeedbackClient";

export default function HelpPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-6">
        <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
          <HelpCircle className="h-3.5 w-3.5" />
          Support & Documentation
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
          Help Center, FAQs & Student Feedback
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ny-text-secondary)]">
          Plain-language guidance on eligibility verification, privacy, uploaded
          documents, Type A/B application submission, and NAYORA AI Copilot.
        </p>
      </div>

      <HelpFeedbackClient />
    </div>
  );
}
