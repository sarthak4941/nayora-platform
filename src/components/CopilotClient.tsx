"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileEdit,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  CopilotMessageRecord,
  Opportunity,
  StudentProfile,
} from "@/types";
import type { CopilotActionType, CopilotGroundingSource } from "@/lib/copilot";
import { evaluateEligibility } from "@/lib/eligibility";
import { CategoryBadge, EligibilityBadge } from "./StatusBadges";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: "live_gemini" | "live_openai" | "demo_simulated";
  providerLabel?: string;
  isError?: boolean;
  retryPayload?: {
    actionType: CopilotActionType;
    text: string;
  };
  followUpPrompts?: string[];
  sources?: CopilotGroundingSource[];
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokenRegex =
    /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:\/[a-zA-Z0-9/?=&_#-]*|https?:\/\/[^\s)]+)\)|(?<!\()\/opportunities\/[a-zA-Z0-9_-]+)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[var(--ny-text)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-[var(--ny-surface)] px-1 py-0.5 font-mono-code text-[0.9em] text-[var(--ny-accent-text)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const internalLinkMatch = part.match(
      /^\[([^\]]+)\]\((\/[a-zA-Z0-9/?=&_#-]*)\)$/
    );
    if (internalLinkMatch) {
      return (
        <Link
          key={idx}
          href={internalLinkMatch[2]}
          className="font-medium text-[var(--ny-accent-text)] underline underline-offset-2 hover:opacity-80"
        >
          {internalLinkMatch[1]}
        </Link>
      );
    }
    const externalLinkMatch = part.match(
      /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/
    );
    if (externalLinkMatch) {
      return (
        <a
          key={idx}
          href={externalLinkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-[var(--ny-accent-text)] underline underline-offset-2 hover:opacity-80"
        >
          {externalLinkMatch[1]} ↗
        </a>
      );
    }
    if (/^\/opportunities\/[a-zA-Z0-9_-]+$/.test(part)) {
      return (
        <Link
          key={idx}
          href={part}
          className="font-medium text-[var(--ny-accent-text)] underline underline-offset-2 hover:opacity-80"
        >
          {part}
        </Link>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderFormattedText(text: string): React.ReactNode {
  return text.split("\n").map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-2" />;

    if (trimmed.startsWith("### ") || trimmed.startsWith("## ")) {
      const headingText = trimmed.replace(/^#{2,3}\s+/, "");
      return (
        <h4
          key={i}
          className="mt-1.5 font-display text-sm font-bold text-[var(--ny-accent-text)]"
        >
          {renderInlineMarkdown(headingText)}
        </h4>
      );
    }

    if (trimmed.startsWith(">")) {
      return (
        <blockquote
          key={i}
          className="my-1 border-l-2 border-[var(--ny-gold)] pl-3 italic text-[var(--ny-text-secondary)]"
        >
          {renderInlineMarkdown(trimmed.replace(/^>\s*/, ""))}
        </blockquote>
      );
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      return (
        <div key={i} className="flex items-start gap-2 pl-1 leading-relaxed">
          <span
            aria-hidden="true"
            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ny-accent)]"
          />
          <span>{renderInlineMarkdown(bulletMatch[1])}</span>
        </div>
      );
    }

    const numberedMatch = trimmed.match(/^(\d+\.)\s+(.+)$/);
    if (numberedMatch) {
      return (
        <div key={i} className="flex items-start gap-2 pl-1 leading-relaxed">
          <span className="shrink-0 font-semibold text-[var(--ny-accent-text)]">
            {numberedMatch[1]}
          </span>
          <span>{renderInlineMarkdown(numberedMatch[2])}</span>
        </div>
      );
    }

    return (
      <p key={i} className="leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>
    );
  });
}

export function CopilotClient({
  opportunities,
  profile,
  initialSlug,
  configStatus,
  initialHistory,
}: {
  opportunities: Opportunity[];
  profile: StudentProfile | null;
  initialSlug?: string;
  configStatus: {
    configured: boolean;
    provider: "gemini" | "openai" | "demo";
    label: string;
  };
  initialHistory: CopilotMessageRecord[];
}) {
  const initialOpp = useMemo(() => {
    if (!initialSlug) return null;
    return (
      opportunities.find(
        (o) => o.slug === initialSlug || o.id === initialSlug
      ) ?? null
    );
  }, [initialSlug, opportunities]);

  const [selectedOppId, setSelectedOppId] = useState<string>(
    initialOpp?.id ?? ""
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    if (initialHistory.length === 0) return [];
    const list: ChatMessage[] = [];
    for (const h of [...initialHistory].reverse()) {
      list.push({ id: `${h.id}-u`, role: "user", content: h.prompt });
      list.push({
        id: h.id,
        role: "assistant",
        content: h.response,
        mode: h.mode,
        providerLabel:
          h.mode === "live_gemini"
            ? "Gemini AI"
            : h.mode === "live_openai"
              ? "OpenAI"
              : "NAYORA Copilot",
      });
    }
    return list;
  });

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [liveVerifyStatus, setLiveVerifyStatus] = useState<
    "ready_pending" | "live_verified" | "error" | "fallback"
  >(() => (configStatus.configured ? "ready_pending" : "fallback"));
  const [liveProviderText, setLiveProviderText] = useState<string>(
    configStatus.label
  );
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, sending]);

  const selectedOpp = useMemo(
    () => opportunities.find((o) => o.id === selectedOppId) ?? null,
    [opportunities, selectedOppId]
  );

  const evaluation = useMemo(() => {
    if (!selectedOpp) return null;
    return evaluateEligibility(profile, selectedOpp);
  }, [profile, selectedOpp]);

  const suggestedPrompts = useMemo(() => {
    if (!selectedOpp) {
      return [
        "Mere liye abhi kaun si scholarships open hain?",
        "Mere profile ke according kaun si internships suitable hain?",
        "Mere paas kaun se documents missing hain?",
        "Meri next application ke liye kya prepare karna hai?",
        "What is NAYORA and how does eligibility checking work?",
      ];
    }
    return [
      `What is the deadline, source link, and stipend for ${selectedOpp.title}?`,
      "Which documents must I prepare and which are missing from my Vault?",
      "Is scheme ki last date aur eligibility rules kya hain?",
      "What does Bonafide Certificate or Domicile Certificate mean here?",
    ];
  }, [selectedOpp]);

  const sendCopilotAction = async (
    actionType: CopilotActionType,
    customText = "",
    appendUserTurn = true
  ) => {
    const promptDisplay =
      customText.trim() ||
      (actionType === "explain_eligibility"
        ? "Explain my eligibility breakdown clearly"
        : actionType === "preparation_plan"
          ? "Build my preparation plan and document checklist"
          : actionType === "draft_response"
            ? "Help me draft a grounded application statement"
            : "Explain difficult eligibility and application terms");

    const nextHistory = messages
      .filter((m) => !m.isError)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    if (appendUserTurn) {
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}`,
          role: "user",
          content: promptDisplay,
        },
      ]);
    }

    setSending(true);
    try {
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          opportunityId: selectedOpp?.id ?? null,
          actionType,
          message: customText,
          history: nextHistory,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        error?: string;
        mode?: ChatMessage["mode"];
        providerLabel?: string;
        isSimulated?: boolean;
        followUpPrompts?: string[];
        sources?: CopilotGroundingSource[];
      };

      if (!res.ok || data.error) {
        setLiveVerifyStatus(res.status === 503 ? "fallback" : "error");
        setLiveProviderText(
          data.error || "Live AI request failed. Click Retry to test again."
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content:
              data.error ||
              "Live AI request could not be completed. Please retry.",
            isError: true,
            retryPayload: { actionType, text: customText },
          },
        ]);
        return;
      }

      if (data.mode === "live_gemini" && data.isSimulated === false) {
        setLiveVerifyStatus("live_verified");
        setLiveProviderText(
          data.providerLabel
            ? `Verified response from ${data.providerLabel}`
            : "Verified live Gemini API response"
        );
      } else {
        setLiveVerifyStatus("fallback");
        setLiveProviderText(data.providerLabel || "Fallback response active");
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.reply || "",
          mode: data.mode,
          providerLabel: data.providerLabel,
          followUpPrompts: data.followUpPrompts,
          sources: data.sources,
        },
      ]);
    } catch {
      setLiveVerifyStatus("error");
      setLiveProviderText("Unable to reach NAYORA Copilot endpoint.");
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content:
            "Unable to reach NAYORA Copilot service. Check connection and retry.",
          isError: true,
          retryPayload: { actionType, text: customText },
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || sending) return;
    setInput("");
    await sendCopilotAction("custom_question", q, true);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard permission denials
    }
  };

  const handleClear = async () => {
    setMessages([]);
    await fetch("/api/copilot", { method: "DELETE", credentials: "same-origin" }).catch(
      () => {}
    );
  };

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-12">
      {/* Left Context Panel */}
      <aside className="min-w-0 space-y-5 lg:col-span-4">
        <div className="nayora-panel rounded-2xl p-5 space-y-4">
          <div>
            <label
              htmlFor="copilot-opp-select"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Copilot Conversation Mode
            </label>
            <select
              id="copilot-opp-select"
              value={selectedOppId}
              onChange={(e) => setSelectedOppId(e.target.value)}
              className="nayora-input mt-2 w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="">
                General NAYORA Assistant (Profile, Docs, Workspace)
              </option>
              {opportunities.map((opp) => (
                <option key={opp.id} value={opp.id}>
                  {opp.title}
                </option>
              ))}
            </select>
          </div>

          {selectedOpp && evaluation ? (
            <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CategoryBadge category={selectedOpp.category} />
                <EligibilityBadge status={evaluation.status} compact />
              </div>
              <p className="mt-2.5 font-display text-sm font-bold text-[var(--ny-text)]">
                {selectedOpp.title}
              </p>
              <p className="mt-1 text-xs text-[var(--ny-text-secondary)]">
                {evaluation.summaryHeadline}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <Link
                  href={`/opportunities/${selectedOpp.slug}/apply`}
                  className="font-semibold text-[var(--ny-accent-text)] hover:underline"
                >
                  Open Apply Workflow →
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] p-4 text-xs">
              <p className="font-semibold text-[var(--ny-accent-text)]">
                General Workspace Mode Active
              </p>
              <p className="mt-1 text-[var(--ny-text-secondary)]">
                Ask about NAYORA features, how to boost profile match quality,
                first-year/Diploma/ITI guidance, or Vault documents — or pick an
                opportunity above.
              </p>
            </div>
          )}

          {/* Quick Guided Actions when Opportunity selected */}
          {selectedOpp && (
            <div className="space-y-2 border-t border-[var(--ny-border)] pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                One-Click Opportunity Actions
              </p>
              <div className="grid gap-2">
                {[
                  {
                    action: "explain_eligibility" as CopilotActionType,
                    label: "Explain My Eligibility",
                    icon: CheckCircle2,
                  },
                  {
                    action: "preparation_plan" as CopilotActionType,
                    label: "Build Document Prep Plan",
                    icon: ClipboardCheck,
                  },
                  {
                    action: "explain_terminology" as CopilotActionType,
                    label: "Decode Portal Terminology",
                    icon: BookOpen,
                  },
                  {
                    action: "draft_response" as CopilotActionType,
                    label: "Draft Statement Outline",
                    icon: FileEdit,
                  },
                ].map((btn) => {
                  const Icon = btn.icon;
                  return (
                    <button
                      key={btn.action}
                      type="button"
                      disabled={sending}
                      onClick={() => sendCopilotAction(btn.action, "", true)}
                      className="nayora-btn-secondary flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium disabled:opacity-50"
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--ny-accent-text)]" />
                      <span>{btn.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Live AI Status Card — displays LIVE GEMINI only after a real API response succeeds */}
        <div className="nayora-panel rounded-2xl p-5 text-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ny-text)]">
              <ShieldCheck className="h-4 w-4 text-[var(--ny-accent-text)]" />
              <span>AI Assistant Status</span>
            </span>
            <span
              data-testid="copilot-status-badge"
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                liveVerifyStatus === "live_verified"
                  ? "border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]"
                  : liveVerifyStatus === "error"
                    ? "border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] text-[var(--ny-danger-text)]"
                    : "border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]"
              }`}
            >
              {liveVerifyStatus === "live_verified"
                ? "LIVE GEMINI"
                : liveVerifyStatus === "error"
                  ? "API Error"
                  : liveVerifyStatus === "ready_pending"
                    ? "Ready"
                    : "Fallback Status"}
            </span>
          </div>
          <p className="text-[var(--ny-text-muted)]">{liveProviderText}</p>
        </div>
      </aside>

      {/* Right Interactive Chat Window */}
      <section className="nayora-panel flex min-h-[540px] flex-col rounded-2xl lg:col-span-8">
        {/* Chat Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ny-border)] px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[var(--ny-text)]">
                NAYORA Copilot
              </p>
              <p className="truncate text-[11px] text-[var(--ny-text-muted)]">
                Context:{" "}
                <strong className="text-[var(--ny-text-secondary)]">
                  {selectedOpp
                    ? selectedOpp.title
                    : "General NAYORA & Student Profile"}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                data-testid="copilot-reset-button"
                className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>New Chat</span>
              </button>
            )}
          </div>
        </div>

        {/* Message List */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="space-y-5 py-6">
              <div className="mx-auto max-w-lg text-center">
                <Sparkles className="mx-auto h-7 w-7 text-[var(--ny-accent-text)]" />
                <h2 className="mt-2 font-display text-lg font-bold text-[var(--ny-text)]">
                  Ask anything about opportunities, eligibility, or applications
                </h2>
                <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                  Copilot reads your current context transparently and separates
                  opportunity criteria from personal guesses.
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-2">
                {suggestedPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      sendCopilotAction("custom_question", prompt, true)
                    }
                    className="rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2 text-left text-xs text-[var(--ny-text-secondary)] transition-colors hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-accent-text)]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${
                  m.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl p-4 text-xs sm:text-sm ${
                    m.role === "user"
                      ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)] font-medium"
                      : m.isError
                        ? "border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] text-[var(--ny-danger-text)]"
                        : "border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)]"
                  }`}
                >
                  {m.role === "user" ? (
                    <p>{m.content}</p>
                  ) : m.isError ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>Response Interrupted</span>
                      </div>
                      <p>{m.content}</p>
                      {m.retryPayload && (
                        <button
                          type="button"
                          onClick={() =>
                            sendCopilotAction(
                              m.retryPayload!.actionType,
                              m.retryPayload!.text,
                              false
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-current px-2.5 py-1 text-xs font-semibold"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ny-border)] pb-2">
                        <span className="font-mono-code text-[10px] uppercase tracking-wider text-[var(--ny-gold-text)]">
                          {m.providerLabel || "NAYORA Copilot"}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(m.id, m.content)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--ny-border-strong)] bg-[var(--ny-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--ny-text-muted)] hover:text-[var(--ny-accent-text)]"
                        >
                          {copiedId === m.id ? (
                            <>
                              <Check className="h-3 w-3 text-[var(--ny-accent-text)]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="space-y-1.5 text-xs sm:text-sm">
                        {renderFormattedText(m.content)}
                      </div>

                      {m.sources && m.sources.length > 0 && (
                        <div className="mt-3 space-y-1.5 border-t border-[var(--ny-border)] pt-2.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                            Sources Referenced
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {m.sources.map((src) =>
                              src.url.startsWith("/") ? (
                                <Link
                                  key={`${src.title}-${src.url}`}
                                  href={src.url}
                                  className="rounded-lg border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--ny-accent-text)] hover:underline"
                                >
                                  {src.title} ({src.sourceName})
                                </Link>
                              ) : (
                                <a
                                  key={`${src.title}-${src.url}`}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="rounded-lg border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--ny-gold-text)] hover:underline"
                                >
                                  {src.title} ({src.sourceName}) ↗
                                </a>
                              )
                            )}
                          </div>
                        </div>
                      )}

                      {m.followUpPrompts && m.followUpPrompts.length > 0 && (
                        <div className="mt-3 space-y-1.5 border-t border-[var(--ny-border)] pt-2.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                            Suggested Follow-ups
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {m.followUpPrompts.map((fp) => (
                              <button
                                key={fp}
                                type="button"
                                disabled={sending}
                                onClick={() =>
                                  sendCopilotAction("custom_question", fp, true)
                                }
                                className="rounded-lg border border-[var(--ny-border-strong)] bg-[var(--ny-surface)] px-2.5 py-1 text-[11px] text-[var(--ny-text-secondary)] hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-accent-text)]"
                              >
                                {fp}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-4 py-3 text-xs text-[var(--ny-text-muted)]">
                <span className="inline-flex gap-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--ny-accent)]" />
                  <span
                    className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--ny-accent)]"
                    style={{ animationDelay: "120ms" }}
                  />
                  <span
                    className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--ny-accent)]"
                    style={{ animationDelay: "240ms" }}
                  />
                </span>
                <span>NAYORA Copilot is thinking...</span>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-[var(--ny-border)] p-4"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              maxLength={1200}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder={
                selectedOpp
                  ? `Ask about ${selectedOpp.title} (deadline, documents, eligibility)...`
                  : "Ask NAYORA Copilot anything (English or Hinglish)..."
              }
              aria-label="Ask AI Opportunity Copilot"
              className="nayora-input flex-1 rounded-xl px-4 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          {input.length > 900 && (
            <p className="mt-1 text-right text-[11px] text-[var(--ny-text-muted)]">
              {input.length}/1200 characters
            </p>
          )}
          {messages.length > 0 && (
            <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--ny-text-muted)]">
              <span>
                Deterministic eligibility verdicts always remain rule-based.
              </span>
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 hover:text-[var(--ny-danger-text)]"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear history</span>
              </button>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
