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
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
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
  isStreaming?: boolean;
  wasStopped?: boolean;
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
    /(\*\*\[[^\]]+\]\((?:\/[a-zA-Z0-9/?=&_#-]*|https?:\/\/[^\s)]+)\)\*\*|\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:\/[a-zA-Z0-9/?=&_#-]*|https?:\/\/[^\s)]+)\)|(?<!\()\/opportunities\/[a-zA-Z0-9_-]+)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    const boldLinkMatch = part.match(
      /^\*\*\[([^\]]+)\]\((\/[a-zA-Z0-9/?=&_#-]*|https?:\/\/[^\s)]+)\)\*\*$/
    );
    if (boldLinkMatch) {
      const label = boldLinkMatch[1];
      const href = boldLinkMatch[2];
      return href.startsWith("/") ? (
        <Link
          key={idx}
          href={href}
          className="font-semibold text-[var(--ny-accent-text)] underline underline-offset-2 hover:opacity-80"
        >
          {label}
        </Link>
      ) : (
        <a
          key={idx}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[var(--ny-accent-text)] underline underline-offset-2 hover:opacity-80"
        >
          {label} ↗
        </a>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[var(--ny-text)]">
          {renderInlineMarkdown(part.slice(2, -2))}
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

function splitTableRow(rowLine: string): string[] {
  const cleaned = rowLine.trim().replace(/^\|/, "").replace(/\|$/, "");
  return cleaned.split("|").map((c) => c.trim());
}

function isMarkdownTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} className="h-2" />);
      i++;
      continue;
    }

    // Markdown table detection (header row + |---|---| separator)
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isMarkdownTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-2 overflow-x-auto rounded-xl border border-[var(--ny-border)]"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[var(--ny-surface)] text-[var(--ny-text)]">
              <tr>
                {headers.map((h, colIdx) => (
                  <th
                    key={colIdx}
                    className="border-b border-[var(--ny-border)] px-3 py-2 font-semibold"
                  >
                    {renderInlineMarkdown(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="border-b border-[var(--ny-border)] last:border-none"
                >
                  {headers.map((_, colIdx) => (
                    <td
                      key={colIdx}
                      className="px-3 py-2 align-top text-[var(--ny-text-secondary)]"
                    >
                      {(row[colIdx] ?? "").split(/<br\s*\/?>/i).map((seg, sIdx) => (
                        <div key={sIdx}>{renderInlineMarkdown(seg.trim())}</div>
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (trimmed === "---" || trimmed === "***") {
      blocks.push(
        <hr key={`hr-${i}`} className="my-2 border-[var(--ny-border)]" />
      );
      i++;
      continue;
    }

    if (/^#{1,4}\s+/.test(trimmed)) {
      const headingText = trimmed.replace(/^#{1,4}\s+/, "");
      blocks.push(
        <h4
          key={`h-${i}`}
          className="mt-2 font-display text-sm font-bold text-[var(--ny-accent-text)]"
        >
          {renderInlineMarkdown(headingText)}
        </h4>
      );
      i++;
      continue;
    }

    if (trimmed.startsWith(">")) {
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-1 border-l-2 border-[var(--ny-gold)] pl-3 italic text-[var(--ny-text-secondary)]"
        >
          {renderInlineMarkdown(trimmed.replace(/^>\s*/, ""))}
        </blockquote>
      );
      i++;
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      blocks.push(
        <div key={`b-${i}`} className="flex items-start gap-2 pl-1 leading-relaxed">
          <span
            aria-hidden="true"
            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ny-accent)]"
          />
          <span>{renderInlineMarkdown(bulletMatch[1])}</span>
        </div>
      );
      i++;
      continue;
    }

    const numberedMatch = trimmed.match(/^(\d+\.)\s+(.+)$/);
    if (numberedMatch) {
      blocks.push(
        <div key={`n-${i}`} className="flex items-start gap-2 pl-1 leading-relaxed">
          <span className="shrink-0 font-semibold text-[var(--ny-accent-text)]">
            {numberedMatch[1]}
          </span>
          <span>{renderInlineMarkdown(numberedMatch[2])}</span>
        </div>
      );
      i++;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>
    );
    i++;
  }

  return blocks;
}

export function CopilotClient({
  opportunities,
  profile,
  initialSlug,
  initialHistory,
}: {
  opportunities: Opportunity[];
  profile: StudentProfile | null;
  initialSlug?: string;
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
      });
    }
    return list;
  });

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [waitingForFirstChunk, setWaitingForFirstChunk] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);

  const handleChatScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    // Pause auto-scroll cleanly if user scrolls upward manually
    shouldAutoScrollRef.current = distanceFromBottom < 72;
  };

  useEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    chatEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
  }, [messages, sending, waitingForFirstChunk]);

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

  const handleStopGenerating = () => {
    abortControllerRef.current?.abort();
  };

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
      .filter((m) => !m.isError && m.content.trim().length > 0)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    shouldAutoScrollRef.current = true;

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

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const assistantMsgId = `a-${Date.now()}`;
    let hasCreatedAssistantBubble = false;
    let streamedText = "";

    setSending(true);
    setWaitingForFirstChunk(true);

    try {
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        signal: controller.signal,
        body: JSON.stringify({
          opportunityId: selectedOpp?.id ?? null,
          actionType,
          message: customText,
          history: nextHistory,
          stream: true,
        }),
      });

      const contentType = res.headers.get("content-type") || "";

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content:
              errData.error ||
              "NAYORA AI Copilot is temporarily unavailable. Please retry.",
            isError: true,
            retryPayload: { actionType, text: customText },
          },
        ]);
        return;
      }

      if (contentType.includes("application/json")) {
        const data = (await res.json()) as {
          reply?: string;
          error?: string;
          followUpPrompts?: string[];
          sources?: CopilotGroundingSource[];
        };
        setWaitingForFirstChunk(false);
        if (data.error) {
          setMessages((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              role: "assistant",
              content: data.error || "NAYORA AI Copilot request could not finish.",
              isError: true,
              retryPayload: { actionType, text: customText },
            },
          ]);
          return;
        }
        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: "assistant",
            content: data.reply || "",
            followUpPrompts: data.followUpPrompts,
            sources: data.sources,
          },
        ]);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error("Empty response stream.");
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let streamErrorMessage = "";

      const handleEventBlock = (block: string) => {
        const lines = block.split("\n");
        let eventName = "message";
        const dataLines: string[] = [];

        for (const rawLine of lines) {
          const line = rawLine.replace(/\r$/, "");
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length === 0) return;

        let parsed: {
          delta?: string;
          reply?: string;
          error?: string;
          aborted?: boolean;
          followUpPrompts?: string[];
          sources?: CopilotGroundingSource[];
        };
        try {
          parsed = JSON.parse(dataLines.join("\n"));
        } catch {
          return;
        }

        if (eventName === "chunk" && typeof parsed.delta === "string") {
          setWaitingForFirstChunk(false);
          streamedText += parsed.delta;

          if (!hasCreatedAssistantBubble) {
            hasCreatedAssistantBubble = true;
            setMessages((prev) => [
              ...prev,
              {
                id: assistantMsgId,
                role: "assistant",
                content: streamedText,
                isStreaming: true,
              },
            ]);
          } else {
            const snapshot = streamedText;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: snapshot } : m
              )
            );
          }
        } else if (eventName === "error") {
          streamErrorMessage =
            parsed.error ||
            "NAYORA AI Copilot is temporarily unavailable. Please retry.";
        } else if (eventName === "done") {
          setWaitingForFirstChunk(false);
          const finalContent = parsed.reply || streamedText;
          if (!hasCreatedAssistantBubble && finalContent) {
            hasCreatedAssistantBubble = true;
            setMessages((prev) => [
              ...prev,
              {
                id: assistantMsgId,
                role: "assistant",
                content: finalContent,
                isStreaming: false,
                wasStopped: Boolean(parsed.aborted),
                followUpPrompts: parsed.followUpPrompts,
                sources: parsed.sources,
              },
            ]);
          } else {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: finalContent,
                      isStreaming: false,
                      wasStopped: Boolean(parsed.aborted),
                      followUpPrompts: parsed.followUpPrompts,
                      sources: parsed.sources,
                    }
                  : m
              )
            );
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const evt of events) {
          if (evt.trim()) handleEventBlock(evt);
        }
      }

      if (buffer.trim()) {
        handleEventBlock(buffer);
      }

      if (streamErrorMessage) {
        setWaitingForFirstChunk(false);
        setMessages((prev) => [
          ...prev.map((m) =>
            m.id === assistantMsgId ? { ...m, isStreaming: false } : m
          ),
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content: streamErrorMessage,
            isError: true,
            retryPayload: { actionType, text: customText },
          },
        ]);
      } else if (hasCreatedAssistantBubble) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId ? { ...m, isStreaming: false } : m
          )
        );
      }
    } catch (err) {
      setWaitingForFirstChunk(false);
      const isAbort = err instanceof Error && err.name === "AbortError";
      if (isAbort) {
        if (hasCreatedAssistantBubble) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, isStreaming: false, wasStopped: true }
                : m
            )
          );
        }
      } else {
        if (hasCreatedAssistantBubble) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, isStreaming: false } : m
            )
          );
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content:
              "NAYORA AI Copilot is temporarily unavailable. Check your connection and retry.",
            isError: true,
            retryPayload: { actionType, text: customText },
          },
        ]);
      }
    } finally {
      abortControllerRef.current = null;
      setWaitingForFirstChunk(false);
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
              Assistant Context
            </label>
            <select
              id="copilot-opp-select"
              value={selectedOppId}
              onChange={(e) => setSelectedOppId(e.target.value)}
              className="nayora-input mt-2 w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="">
                General NAYORA AI Copilot (Profile, Docs, Workspace)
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
                Workspace Guidance Active
              </p>
              <p className="mt-1 text-[var(--ny-text-secondary)]">
                Ask about eligible schemes, Vault documents, application
                deadlines, or pick an opportunity above for rule-grounded answers.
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
      </aside>

      {/* Right Interactive Chat Window */}
      <section className="nayora-panel flex min-h-[540px] max-h-[760px] flex-col rounded-2xl lg:col-span-8">
        {/* Chat Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ny-border)] px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[var(--ny-text)]">
                NAYORA AI Copilot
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
            {sending && (
              <button
                type="button"
                onClick={handleStopGenerating}
                data-testid="copilot-stop-button"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--ny-danger-text)] hover:opacity-90"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop Generating</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                disabled={sending}
                onClick={handleClear}
                data-testid="copilot-reset-button"
                className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>New Chat</span>
              </button>
            )}
          </div>
        </div>

        {/* Message List */}
        <div
          ref={scrollContainerRef}
          onScroll={handleChatScroll}
          className="flex-1 space-y-4 overflow-y-auto p-5"
        >
          {messages.length === 0 ? (
            <div className="space-y-5 py-6">
              <div className="mx-auto max-w-lg text-center">
                <Sparkles className="mx-auto h-7 w-7 text-[var(--ny-accent-text)]" />
                <h2 className="mt-2 font-display text-lg font-bold text-[var(--ny-text)]">
                  Ask anything about opportunities, eligibility, or applications
                </h2>
                <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                  NAYORA AI Copilot reads your profile and catalog transparently
                  without inventing schemes, deadlines, or rules.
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
                  className={`max-w-[92%] rounded-2xl p-4 text-xs sm:text-sm ${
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
                        <span>Unable to Complete Response</span>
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
                        <span className="inline-flex items-center gap-1.5 font-mono-code text-[10px] font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
                          <span>NAYORA AI Copilot</span>
                          {m.isStreaming && (
                            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--ny-accent)]" />
                          )}
                          {m.wasStopped && (
                            <span className="text-[var(--ny-text-muted)]">
                              · Stopped
                            </span>
                          )}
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

                      {!m.isStreaming && m.sources && m.sources.length > 0 && (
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

                      {!m.isStreaming &&
                        m.followUpPrompts &&
                        m.followUpPrompts.length > 0 && (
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

          {waitingForFirstChunk && (
            <div className="flex justify-start" data-testid="copilot-thinking">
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
                <span>NAYORA is thinking...</span>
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
                  ? `Ask NAYORA AI Copilot about ${selectedOpp.title}...`
                  : "Ask NAYORA AI Copilot anything (English or Hinglish)..."
              }
              aria-label="Ask NAYORA AI Copilot"
              className="nayora-input flex-1 rounded-xl px-4 py-2.5 text-sm"
            />
            {sending ? (
              <button
                type="button"
                onClick={handleStopGenerating}
                className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--ny-danger-text)]"
              >
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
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
                disabled={sending}
                onClick={handleClear}
                className="inline-flex items-center gap-1 hover:text-[var(--ny-danger-text)] disabled:opacity-50"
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
