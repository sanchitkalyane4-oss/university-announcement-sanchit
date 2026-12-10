"use client";

import {
  Check,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ChatMessage, ChatSummaryResponse } from "@/types/announcement";

export function CommunityChat({ communityId }: { communityId: string }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [draft, setDraft] = useState("");
  const [assistMode, setAssistMode] = useState<"fix_grammar" | "make_formal" | "make_concise">(
    "fix_grammar"
  );
  const [polishedPreview, setPolishedPreview] = useState<string | null>(null);
  const [summaryCard, setSummaryCard] = useState<ChatSummaryResponse | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const historyQuery = useQuery({
    queryKey: ["community-chat", communityId],
    queryFn: () => api.chat.messages(communityId),
    enabled: Boolean(communityId && user),
  });

  useEffect(() => {
    if (historyQuery.data) {
      setMessages(historyQuery.data.messages);
      setUnreadCount(historyQuery.data.unread_count);
    }
  }, [historyQuery.data]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    if (!communityId || !user) return;
    const token = localStorage.getItem("noir_token");
    if (!token) return;

    const ws = new WebSocket(api.chat.wsUrl(communityId, token));
    wsRef.current = ws;

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onmessage = (event) => {
      try {
        const incoming = JSON.parse(event.data) as ChatMessage;
        setMessages((prev) =>
          prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
        );
      } catch {
        // Ignore malformed frames
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [communityId, user]);

  const summarizeMutation = useMutation({
    mutationFn: (scope: "unread" | "last_24h" | "last_50") =>
      api.chat.summarize(communityId, scope),
    onSuccess: (res) => {
      setSummaryCard(res);
    },
  });

  const assistMutation = useMutation({
    mutationFn: () => api.chat.assist(communityId, draft, assistMode),
    onSuccess: (res) => {
      setPolishedPreview(res.improved_text);
    },
  });

  const markReadMutation = useMutation({
    mutationFn: () => api.chat.markRead(communityId),
    onSuccess: () => setUnreadCount(0),
  });

  const sendText = async (textToSend: string) => {
    const cleaned = textToSend.trim();
    if (!cleaned) return;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ content: cleaned }));
    } else {
      const sent = await api.chat.sendMessage(communityId, cleaned);
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
    }
    setDraft("");
    setPolishedPreview(null);
    markReadMutation.mutate();
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    await sendText(draft);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-blue-700" />
          <h2 className="text-base font-semibold text-slate-900">Community Live Chat</h2>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
              wsConnected
                ? "bg-emerald-50 text-emerald-700"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                wsConnected ? "bg-emerald-500" : "bg-slate-400"
              }`}
            />
            {wsConnected ? "Live" : "REST"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => summarizeMutation.mutate("unread")}
              disabled={summarizeMutation.isPending}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {summarizeMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Catch Me Up ({unreadCount} unread)
            </button>
          )}
          <button
            type="button"
            onClick={() => summarizeMutation.mutate("last_24h")}
            disabled={summarizeMutation.isPending}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            Summarize 24h
          </button>
          <button
            type="button"
            onClick={() => summarizeMutation.mutate("last_50")}
            disabled={summarizeMutation.isPending}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            Last 50
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markReadMutation.mutate()}
              className="rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100"
            >
              Mark Read
            </button>
          )}
        </div>
      </div>

      {/* One-Shot Catch-Up Summary Card */}
      {summarizeMutation.isError && (
        <p className="mt-3 text-xs text-red-600">{summarizeMutation.error.message}</p>
      )}

      {summaryCard && (
        <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="font-semibold text-blue-900">
                One-Shot Chat Catch-Up ({summaryCard.message_count} messages)
              </span>
              <span className="ml-2 text-[10px] text-blue-700">{summaryCard.ai_model}</span>
            </div>
            <button
              type="button"
              onClick={() => setSummaryCard(null)}
              aria-label="Close summary"
              className="rounded p-1 text-blue-700 hover:bg-blue-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-2 leading-relaxed text-slate-800">{summaryCard.tldr}</p>

          {summaryCard.decisions.length > 0 && (
            <div className="mt-3">
              <p className="font-semibold text-slate-900">Key Decisions:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
                {summaryCard.decisions.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>
          )}

          {summaryCard.action_items.length > 0 && (
            <div className="mt-3">
              <p className="font-semibold text-slate-900">Action Items:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
                {summaryCard.action_items.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          {summaryCard.open_questions.length > 0 && (
            <div className="mt-3">
              <p className="font-semibold text-slate-900">Open Questions:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
                {summaryCard.open_questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Messages Feed */}
      <div className="mt-4 h-96 space-y-2.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-4">
        {historyQuery.isLoading ? (
          <p className="text-xs text-slate-500">Loading chat history...</p>
        ) : messages.length === 0 ? (
          <p className="py-12 text-center text-xs text-slate-500">
            No messages yet. Start the conversation below!
          </p>
        ) : (
          messages.map((msg) => {
            const isMe = msg.sender_id === user?.id;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
              >
                <span className="mb-0.5 text-[10px] text-slate-500">
                  {msg.sender_name} •{" "}
                  {new Date(msg.created_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                <div
                  className={`max-w-[82%] rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                    isMe
                      ? "bg-blue-700 text-white"
                      : "border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* AI Polish Preview Bar */}
      {polishedPreview && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-emerald-900">AI Suggested Rewrite:</span>
            <button
              type="button"
              onClick={() => setPolishedPreview(null)}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 text-slate-800">{polishedPreview}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(polishedPreview);
                setPolishedPreview(null);
              }}
              className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2.5 py-1 font-medium text-emerald-800 hover:bg-emerald-100"
            >
              <Check className="h-3 w-3" />
              Apply to Draft
            </button>
            <button
              type="button"
              onClick={() => sendText(polishedPreview)}
              className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 font-medium text-white hover:bg-emerald-800"
            >
              <Send className="h-3 w-3" />
              Send Now
            </button>
          </div>
        </div>
      )}

      {assistMutation.isError && (
        <p className="mt-2 text-xs text-red-600">{assistMutation.error.message}</p>
      )}

      {/* Composer + AI Writing Assistant Controls */}
      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500">AI Assist Mode:</span>
          {(
            [
              ["fix_grammar", "Fix Spelling & Grammar"],
              ["make_formal", "Make Formal"],
              ["make_concise", "Make Concise"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setAssistMode(val)}
              className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                assistMode === val
                  ? "bg-blue-100 text-blue-800"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSend} className="flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write a message to the community..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => assistMutation.mutate()}
            disabled={assistMutation.isPending || draft.trim().length < 2}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            {assistMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5 text-blue-700" />
            )}
            AI Polish
          </button>
          <button
            type="submit"
            disabled={!draft.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </div>
    </section>
  );
}
