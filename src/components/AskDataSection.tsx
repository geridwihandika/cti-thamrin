"use client";

import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Filter,
  History,
  Info,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Newspaper,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { AskResponse } from "@/lib/types";

interface AskDataSectionProps {
  snapshotDate: string;
  fetchedAt?: string | null;
  newsCount?: number;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  question?: string;
  response?: AskResponse;
}

interface ChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

const SESSIONS_STORAGE_KEY = "cti_tanya_ai_sessions_v1";
const ACTIVE_SESSION_STORAGE_KEY = "cti_tanya_ai_active_session_v1";
const MAX_SAVED_SESSIONS = 20;

const PRESET_QUESTIONS = [
  "Perbedaan DM-i BYD vs Hybrid Suzuki",
  "Strategi hadapi perang harga EV China",
  "Bandingkan MPV BYD dan Wuling",
];

function formatLiveWibShort(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  const datePart = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
  const timePart = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Jakarta",
  })
    .format(d)
    .replace(/\./g, ":");
  return `${datePart}, ${timePart} WIB`;
}

function formatSessionTimeShort(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  const datePart = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(d);
  const timePart = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  })
    .format(d)
    .replace(/\./g, ":");
  return `${datePart}, ${timePart}`;
}

export function AskDataSection({
  snapshotDate,
  fetchedAt,
  newsCount = 0,
}: AskDataSectionProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  // Hydrate persisted chat sessions from localStorage on mount
  useEffect(() => {
    try {
      const rawSessions = window.localStorage.getItem(SESSIONS_STORAGE_KEY);
      const rawActiveId = window.localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
      if (rawSessions) {
        const parsed = JSON.parse(rawSessions) as ChatSession[];
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (s) =>
              s &&
              typeof s.id === "string" &&
              typeof s.title === "string" &&
              Array.isArray(s.messages)
          );
          setSessions(valid);
          if (rawActiveId && valid.some((s) => s.id === rawActiveId)) {
            setActiveSessionId(rawActiveId);
          }
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist sessions & active selection to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        SESSIONS_STORAGE_KEY,
        JSON.stringify(sessions.slice(0, MAX_SAVED_SESSIONS))
      );
      if (activeSessionId) {
        window.localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, activeSessionId);
      } else {
        window.localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore quota/storage errors
    }
  }, [sessions, activeSessionId, hydrated]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? null;
  const activeMessages = activeSession?.messages ?? [];

  const submitQuestion = async (qInput: string, forceRefresh = false) => {
    const trimmed = qInput.trim();
    if (!trimmed || loading) return;

    setErrorMsg(null);

    const nowIso = new Date().toISOString();
    const targetSessionId = activeSessionId ?? `chat-${Date.now()}`;
    const existingMessages = activeSession?.messages ?? [];

    const baseMessages =
      forceRefresh &&
      existingMessages.length >= 2 &&
      existingMessages[existingMessages.length - 1]?.role === "assistant"
        ? existingMessages.slice(0, -1)
        : existingMessages;

    const historyPayload = baseMessages
      .filter((m) => m.content.trim().length > 0)
      .slice(-6)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    if (!forceRefresh) {
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: trimmed,
      };
      const nextMessages = [...existingMessages, userMsg];

      setSessions((prev) => {
        const exists = prev.some((s) => s.id === targetSessionId);
        if (exists) {
          return [
            {
              ...prev.find((s) => s.id === targetSessionId)!,
              updatedAt: nowIso,
              messages: nextMessages,
            },
            ...prev.filter((s) => s.id !== targetSessionId),
          ].slice(0, MAX_SAVED_SESSIONS);
        }
        const title =
          trimmed.length > 52 ? `${trimmed.slice(0, 50)}…` : trimmed;
        return [
          {
            id: targetSessionId,
            title,
            updatedAt: nowIso,
            messages: nextMessages,
          },
          ...prev,
        ].slice(0, MAX_SAVED_SESSIONS);
      });
      setActiveSessionId(targetSessionId);
      setQuestion("");
    }

    setLoading(true);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          forceRefresh,
          history: historyPayload,
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(errBody.error || "Gagal memproses pertanyaan.");
        return;
      }

      const data = (await res.json()) as AskResponse;
      const assistantContent =
        data.answer ||
        data.message ||
        "Fitur AI belum aktif — isi LLM_API_KEY di .env.local.";

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: assistantContent,
        question: trimmed,
        response: data,
      };

      const replyIso = new Date().toISOString();
      setSessions((prev) =>
        prev.map((sess) => {
          if (sess.id !== targetSessionId) return sess;
          const base =
            forceRefresh &&
            sess.messages[sess.messages.length - 1]?.role === "assistant"
              ? sess.messages.slice(0, -1)
              : sess.messages;
          return {
            ...sess,
            updatedAt: replyIso,
            messages: [...base, assistantMsg],
          };
        })
      );
    } catch {
      setErrorMsg("Gagal menghubungi endpoint /api/ask.");
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(question, false);
  };

  const handleNewChat = () => {
    if (loading) return;
    setActiveSessionId(null);
    setQuestion("");
    setErrorMsg(null);
    setMobileHistoryOpen(false);
  };

  const handleSelectSession = (sessionId: string) => {
    if (loading) return;
    setActiveSessionId(sessionId);
    setErrorMsg(null);
    setMobileHistoryOpen(false);
  };

  const handleDeleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    if (loading) return;
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (activeSessionId === sessionId) {
      setActiveSessionId(null);
      setErrorMsg(null);
    }
  };

  const renderSessionList = () => (
    <div className="space-y-1.5">
      {sessions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-3 py-4 text-center text-[11.5px] text-[#64748B]">
          Belum ada riwayat sesi chat. Ajukan pertanyaan untuk memulai sesi baru.
        </div>
      ) : (
        sessions.map((sess) => {
          const isActive = sess.id === activeSessionId;
          const timeLabel = formatSessionTimeShort(sess.updatedAt);
          return (
            <div
              key={sess.id}
              onClick={() => handleSelectSession(sess.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleSelectSession(sess.id);
                }
              }}
              className={`group flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                isActive
                  ? "border-[#BFD9EF] bg-[#EBF4FB] text-[#003F73]"
                  : "border-transparent bg-white text-[#334155] hover:border-[#EAECF0] hover:bg-[#F8FAFC]"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div
                  className={`truncate text-[12.5px] leading-snug ${
                    isActive ? "font-semibold text-[#003F73]" : "font-medium text-[#111827]"
                  }`}
                >
                  {sess.title}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#64748B]">
                  <span>{sess.messages.length} pesan</span>
                  {timeLabel && <span>· {timeLabel}</span>}
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => handleDeleteSession(e, sess.id)}
                title="Hapus sesi chat"
                aria-label={`Hapus sesi ${sess.title}`}
                className="mt-0.5 shrink-0 rounded p-1 text-[#94A3AF] opacity-80 transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C] lg:opacity-0 lg:group-hover:opacity-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[270px_1fr]">
      {/* Desktop Left Panel: Riwayat Sesi Chat */}
      <aside className="hidden rounded-xl border border-[#EAECF0] bg-white p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.03)] lg:flex lg:flex-col">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#F1F5F9] pb-3">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#111827]">
            <History className="h-4 w-4 text-[#003F73]" />
            <span>Riwayat Sesi</span>
            {sessions.length > 0 && (
              <span className="rounded-full bg-[#F1F5F9] px-1.5 py-0.5 text-[10.5px] font-medium text-[#475569]">
                {sessions.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#003F73] px-2.5 text-[11.5px] font-medium text-white transition-colors hover:bg-[#002F57] disabled:opacity-60"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            Chat Baru
          </button>
        </div>

        <div className="max-h-[540px] overflow-y-auto pr-0.5">
          {renderSessionList()}
        </div>
      </aside>

      {/* Main Chat Workspace */}
      <section className="flex min-w-0 flex-col rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:p-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F1F5F9] pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EBF4FB] text-[#003F73]">
                <MessageSquareText className="h-4 w-4" />
              </span>
              <h2 className="text-[16px] font-semibold text-[#111827]">
                Tanya Data Kompetitor
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-medium text-[#047857]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                <span>
                  Data Realtime
                  {newsCount > 0 ? ` · ${newsCount} berita` : ""}
                  {fetchedAt ? ` · ${formatLiveWibShort(fetchedAt)}` : ""}
                </span>
              </span>
            </div>
            <p className="text-[12.5px] text-[#6B7280]">
              Tanya apa saja secara global layaknya ChatGPT (teknologi EV, perbandingan merek, strategi sales, hingga pertanyaan lanjutan) — otomatis diperkaya data katalog &amp; berita realtime bila relevan.
            </p>
          </div>

          {/* Mobile Controls: Toggle Riwayat Sesi + Chat Baru */}
          <div className="flex w-full items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen((prev) => !prev)}
              className="inline-flex h-8 flex-1 items-center justify-between gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-[12px] font-medium text-[#374151]"
            >
              <span className="inline-flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-[#003F73]" />
                Riwayat Sesi ({sessions.length})
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  mobileHistoryOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            <button
              type="button"
              onClick={handleNewChat}
              disabled={loading}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#003F73] px-3 text-[12px] font-medium text-white transition-colors hover:bg-[#002F57] disabled:opacity-60"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Chat Baru
            </button>
          </div>
        </div>

        {/* Mobile Expandable History Drawer */}
        {mobileHistoryOpen && (
          <div className="mt-3 max-h-[260px] overflow-y-auto rounded-lg border border-[#EAECF0] bg-[#F8FAFC] p-2.5 lg:hidden">
            {renderSessionList()}
          </div>
        )}

        {/* Preset Question Chips (shown cleanly at start) */}
        {activeMessages.length === 0 && (
          <div className="mt-4 space-y-2">
            <span className="block text-[11.5px] font-medium text-[#6B7280]">
              Contoh tanya:
            </span>
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
              {PRESET_QUESTIONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={loading}
                  onClick={() => void submitQuestion(preset, false)}
                  className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2 text-left text-[12.5px] font-medium text-[#374151] transition-colors hover:border-[#003F73] hover:bg-[#EBF4FB] hover:text-[#003F73] disabled:opacity-60 sm:w-auto sm:rounded-full sm:px-3 sm:py-1 sm:text-[11.5px]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Multi-turn Conversation Thread */}
        {activeMessages.length > 0 && (
          <div className="mt-4 space-y-4">
            {activeMessages.map((msg, idx) => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-[#003F73] px-4 py-2.5 text-[13px] leading-relaxed text-white shadow-2xs sm:max-w-[78%]">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              const result = msg.response;
              const isLatestAssistant = idx === activeMessages.length - 1;
              const topMatchedNews = result?.matchedNews?.slice(0, 4) ?? [];
              const hasLocalContext = Boolean(
                result &&
                  (result.matchedModels.length > 0 || topMatchedNews.length > 0)
              );

              return (
                <div key={msg.id} className="space-y-3">
                  {result && hasLocalContext && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EAECF0] bg-[#F8FAFC] px-3.5 py-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                        <span className="inline-flex items-center gap-1 font-medium text-[#6B7280]">
                          <Filter className="h-3.5 w-3.5" />
                          Konteks Terdeteksi:
                        </span>
                        {result.appliedFilter.summaryChips.map((chip) => (
                          <span
                            key={chip}
                            className="rounded-md bg-[#EBF4FB] px-2 py-0.5 text-[11px] font-medium text-[#003F73]"
                          >
                            {chip}
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#374151]">
                        {result.matchedModels.length > 0 && (
                          <span className="rounded-full bg-white px-2.5 py-0.5 ring-1 ring-[#E5E7EB]">
                            {result.matchedModels.length} tipe cocok
                          </span>
                        )}
                        {topMatchedNews.length > 0 && (
                          <span className="rounded-full bg-white px-2.5 py-0.5 ring-1 ring-[#E5E7EB]">
                            {topMatchedNews.length} berita
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {result?.configured && result.answer ? (
                    <div className="rounded-xl border border-[#EAECF0] bg-[#F8FAFC] p-4">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#003F73]">
                            <Sparkles className="h-3.5 w-3.5" />
                            Jawaban AI
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#168A5B]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Realtime{" "}
                            {result.fetchedAt
                              ? formatLiveWibShort(result.fetchedAt)
                              : result.snapshotDate || snapshotDate}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {result.cached && (
                            <span className="rounded-md bg-[#EBF4FB] px-2 py-0.5 text-[11px] font-medium text-[#003F73]">
                              Cache
                            </span>
                          )}
                          {isLatestAssistant && msg.question && (
                            <button
                              type="button"
                              onClick={() => void submitQuestion(msg.question!, true)}
                              disabled={loading}
                              className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB] disabled:opacity-50"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Perbarui Live
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="whitespace-pre-line text-[13px] leading-relaxed text-[#111827]">
                        {result.answer}
                      </p>

                      {result.highlights && result.highlights.length > 0 && (
                        <ul className="mt-3 list-disc space-y-1 pl-4 text-[12.5px] text-[#374151]">
                          {result.highlights.map((item, hIdx) => (
                            <li key={hIdx} className="leading-relaxed">
                              {item}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-[12.5px] text-[#B45309]">
                      <div className="flex items-start gap-2.5">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                        <span>{msg.content}</span>
                      </div>
                    </div>
                  )}

                  {topMatchedNews.length > 0 && (
                    <div className="rounded-xl border border-[#EAECF0] bg-white p-4">
                      <div className="mb-3 flex items-center gap-2 text-[12.5px] font-semibold text-[#111827]">
                        <Newspaper className="h-4 w-4 text-[#003F73]" />
                        Berita Realtime Terkait ({topMatchedNews.length})
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                        {topMatchedNews.map((n) => (
                          <div
                            key={n.id}
                            className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] p-3 text-[12px]"
                          >
                            <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="rounded bg-[#EBF4FB] px-1.5 py-0.5 text-[10.5px] font-medium text-[#003F73]">
                                  {n.category}
                                </span>
                                {n.brands.map((b) => (
                                  <span
                                    key={b}
                                    className="rounded bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-[#374151] ring-1 ring-[#E5E7EB]"
                                  >
                                    {b}
                                  </span>
                                ))}
                              </div>
                              <span className="text-[11px] text-[#6B7280]">
                                {n.source} · {formatLiveWibShort(n.publishedAt)}
                              </span>
                            </div>
                            <a
                              href={n.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-start gap-1 font-semibold text-[#111827] hover:text-[#003F73] hover:underline"
                            >
                              <span>{n.title}</span>
                              <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            </a>
                            <p className="mt-1 line-clamp-2 text-[11.5px] text-[#4B5563]">
                              {n.snippet}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] text-[#B91C1C]">
            {errorMsg}
          </div>
        )}

        {loading && (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#EAECF0] bg-[#F8FAFC] px-4 py-3.5">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#003F73]" />
            <div>
              <p className="text-[13px] font-medium text-[#374151]">
                Menyusun jawaban AI...
              </p>
              <p className="text-[11.5px] text-[#6B7280]">
                Memadukan pengetahuan otomotif global dengan data kompetitor &amp; berita realtime.
              </p>
            </div>
          </div>
        )}

        {/* Input Form */}
        <form
          onSubmit={handleFormSubmit}
          className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-end"
        >
          <textarea
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!loading && question.trim()) {
                  void submitQuestion(question, false);
                }
              }
            }}
            maxLength={300}
            placeholder={
              activeMessages.length > 0
                ? "Tanyakan pertanyaan lanjutan atau topik baru..."
                : "Tanyakan apa saja: teknologi EV, perbandingan merek, strategi sales, atau harga & berita terbaru..."
            }
            aria-label="Pertanyaan bahasa alami"
            className="min-h-[76px] w-full resize-none rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-[14px] leading-relaxed text-[#111827] placeholder-[#9CA3AF] shadow-[0_1px_2px_rgba(16,24,40,0.02)] focus:border-[#003F73] focus:outline-none sm:min-h-[46px] sm:flex-1 sm:rounded-lg sm:py-2.5 sm:text-[13px]"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#003F73] px-4 text-[13.5px] font-medium text-white shadow-xs transition-colors hover:bg-[#002F57] disabled:opacity-60 sm:h-[46px] sm:w-auto sm:rounded-lg sm:text-[13px]"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Memproses...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                Tanya AI
              </>
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
