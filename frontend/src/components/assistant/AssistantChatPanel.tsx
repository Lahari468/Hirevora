import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Bot,
  FileText,
  History,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { Button } from "../ui/Button.js";
import { Badge } from "../ui/Badge.js";
import { LoadingSpinner } from "../ui/LoadingSpinner.js";
import { assistantService } from "../../services/assistantService.js";
import { useAuth } from "../../context/AuthContext.js";
import { cn } from "../../lib/cn.js";
import type {
  ApiResponse,
  AssistantCitation,
  AssistantContextType,
  AssistantConversationSummary,
  AssistantMessage,
  UserRole,
} from "../../types/index.js";

export interface AssistantChatPanelProps {
  role: UserRole;
  suggestions: string[];
  subtitle?: string;
  initialContextType?: AssistantContextType;
  initialContextId?: string;
  initialContextLabel?: string;
  initialPrompt?: string;
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as ApiResponse).message;
    if (typeof msg === "string" && msg.trim()) {
      return msg;
    }
  }
  return fallback;
}

function getValidatedCitationPath(
  citation: AssistantCitation,
  role: UserRole
): string | null {
  if (citation.sourceType !== "JOB") {
    return null;
  }
  const id = citation.sourceId?.trim();
  if (!id || !/^[0-9a-fA-F-]{8,}$/.test(id)) {
    return null;
  }
  if (role === "CANDIDATE") return `/candidate/jobs/${id}`;
  if (role === "RECRUITER") return `/recruiter/jobs/${id}`;
  if (role === "ADMIN") return `/admin/jobs/${id}`;
  return null;
}

function formatSourceTypeLabel(sourceType: AssistantCitation["sourceType"]): string {
  return sourceType === "JOB" ? "Job" : "Platform Doc";
}

export function AssistantChatPanel({
  role,
  suggestions,
  subtitle,
  initialContextType,
  initialContextId,
  initialContextLabel,
  initialPrompt,
}: AssistantChatPanelProps): JSX.Element {
  const { user } = useAuth();
  const isDemo = Boolean(user?.isDemo);
  const [conversations, setConversations] = useState<AssistantConversationSummary[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [isLoadingConversation, setIsLoadingConversation] = useState(false);

  const [contextType, setContextType] = useState<AssistantContextType>(
    initialContextType && initialContextId ? initialContextType : "GENERAL"
  );
  const [contextId, setContextId] = useState<string | undefined>(
    initialContextType && initialContextId ? initialContextId : undefined
  );
  const [contextLabel, setContextLabel] = useState<string | undefined>(
    initialContextLabel
  );

  const [input, setInput] = useState(initialPrompt ?? "");
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    setIsLoadingList(true);
    setListError(null);
    try {
      const res = await assistantService.listConversations({ page: 1, limit: 30 });
      setConversations(res.data?.items ?? []);
    } catch (err) {
      setListError(extractErrorMessage(err, "Unable to load conversation history."));
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages, isSending]);

  const handleSelectConversation = async (id: string): Promise<void> => {
    if (isSending) return;
    setIsLoadingConversation(true);
    setSendError(null);
    setLastFailedMessage(null);
    setIsMobileHistoryOpen(false);
    try {
      const res = await assistantService.getConversation(id);
      const detail = res.data;
      if (detail) {
        setActiveConversationId(detail.id);
        setMessages(detail.messages ?? []);
        const nextType =
          detail.contextType === "JOB" || detail.contextType === "APPLICATION"
            ? detail.contextType
            : "GENERAL";
        setContextType(nextType);
        setContextId(detail.contextId ?? undefined);
        setContextLabel(undefined);
      }
    } catch (err) {
      setSendError(extractErrorMessage(err, "Unable to load this conversation."));
    } finally {
      setIsLoadingConversation(false);
    }
  };

  const handleNewConversation = (): void => {
    setActiveConversationId(null);
    setMessages([]);
    setSendError(null);
    setLastFailedMessage(null);
    setIsMobileHistoryOpen(false);
  };

  const handleClearContext = (): void => {
    setContextType("GENERAL");
    setContextId(undefined);
    setContextLabel(undefined);
  };

  const handleDeleteConversation = async (id: string): Promise<void> => {
    setDeletingId(id);
    try {
      await assistantService.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (err) {
      setSendError(extractErrorMessage(err, "Unable to delete conversation."));
    } finally {
      setDeletingId(null);
    }
  };

  const submitMessage = async (rawText: string): Promise<void> => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    setSendError(null);
    setLastFailedMessage(null);

    const optimisticUserMsg: AssistantMessage = {
      id: `temp-user-${Date.now()}`,
      sender: "USER",
      content: trimmed,
      citations: [],
      insufficientContext: false,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setInput("");

    try {
      const payload = {
        message: trimmed,
        ...(activeConversationId ? { conversationId: activeConversationId } : {}),
        ...(contextType !== "GENERAL" && contextId
          ? { contextType, contextId }
          : { contextType: "GENERAL" as const }),
      };

      const res = await assistantService.sendMessage(payload);
      const data = res.data;
      if (!data) {
        throw new Error("Empty assistant response");
      }

      setActiveConversationId(data.conversationId);
      setMessages((prev) => {
        const withoutOptimistic = prev.filter((m) => m.id !== optimisticUserMsg.id);
        return [...withoutOptimistic, data.userMessage, data.assistantMessage];
      });

      setConversations((prev) => {
        const nowIso = new Date().toISOString();
        const existing = prev.find((c) => c.id === data.conversationId);
        const updatedSummary: AssistantConversationSummary = existing
          ? { ...existing, title: data.title, updatedAt: nowIso }
          : {
              id: data.conversationId,
              title: data.title,
              role,
              contextType,
              contextId: contextId ?? null,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
        return [updatedSummary, ...prev.filter((c) => c.id !== data.conversationId)];
      });
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      setLastFailedMessage(trimmed);
      setSendError(
        extractErrorMessage(
          err,
          "The assistant could not respond right now. Please try again."
        )
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    void submitMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitMessage(input);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-surface-border px-3 py-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-navy-500">
          Conversations
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleNewConversation}
          aria-label="New conversation"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          New chat
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {isLoadingList ? (
          <div className="flex items-center justify-center py-8">
            <LoadingSpinner size="sm" />
          </div>
        ) : listError ? (
          <div className="rounded-md border border-danger-200 bg-danger-50 p-3 text-xs text-danger-700">
            <p>{listError}</p>
            <button
              type="button"
              onClick={() => void loadConversations()}
              className="mt-2 font-medium underline"
            >
              Retry
            </button>
          </div>
        ) : conversations.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-navy-400">
            No conversations yet. Start a new chat!
          </p>
        ) : (
          <ul className="space-y-1" aria-label="Conversation history">
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              return (
                <li key={conv.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleSelectConversation(conv.id)}
                    className={cn(
                      "flex-1 truncate rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors",
                      isActive
                        ? "bg-accent-50 text-accent-700"
                        : "text-navy-700 hover:bg-surface-muted"
                    )}
                    title={conv.title}
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteConversation(conv.id)}
                    disabled={isDemo || deletingId === conv.id}
                    title={isDemo ? "Read-only in demo" : undefined}
                    aria-label={`Delete conversation ${conv.title}`}
                    className="rounded p-1.5 text-navy-400 hover:bg-danger-50 hover:text-danger-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );

  return (
    <div className="relative flex h-[calc(100vh-11rem)] min-h-[520px] overflow-hidden rounded-xl border border-surface-border bg-white shadow-sm">
      {/* Desktop conversation sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-surface-border bg-surface-subtle lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile conversation drawer */}
      {isMobileHistoryOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Conversation history drawer"
        >
          <div
            className="fixed inset-0 bg-navy-950/40"
            onClick={() => setIsMobileHistoryOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-end border-b border-surface-border px-3 py-2">
              <button
                type="button"
                onClick={() => setIsMobileHistoryOpen(false)}
                aria-label="Close conversation history"
                className="rounded p-1 text-navy-500 hover:bg-surface-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main chat pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar inside chat panel */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="lg:hidden"
              onClick={() => setIsMobileHistoryOpen(true)}
              aria-label="Toggle conversation history"
            >
              <History className="h-4 w-4" />
              History
            </Button>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent-600" />
              <span className="text-sm font-semibold text-navy-900">
                Hirevora AI Assistant
              </span>
            </div>
            {contextType !== "GENERAL" && contextId && (
              <Badge variant="accent" className="gap-1">
                <span>
                  {contextType === "JOB" ? "Job Context" : "Application Context"}
                  {contextLabel ? `: ${contextLabel}` : ""}
                </span>
                {!activeConversationId && (
                  <button
                    type="button"
                    onClick={handleClearContext}
                    aria-label="Clear context"
                    className="ml-1 hover:text-navy-900"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </Badge>
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-navy-500">{subtitle}</p>
          )}
        </div>

        {/* Demo read-only notice */}
        {isDemo && (
          <div
            role="note"
            className="mx-4 mt-3 flex items-start gap-2.5 rounded-lg border border-warning-200 bg-warning-50 px-3.5 py-2.5 text-xs text-warning-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-600" />
            <span>
              AI Assistant chat is unavailable in read-only demo sessions because sending prompts and saving conversations are disabled for public demo accounts. Sign up for a free account to use the AI assistant.
            </span>
          </div>
        )}

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {isLoadingConversation ? (
            <div className="flex h-full items-center justify-center">
              <LoadingSpinner size="md" />
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex max-w-2xl flex-col items-center justify-center py-8 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-accent-50 text-accent-600">
                <Bot className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-navy-900">
                How can I help you today?
              </h2>
              <p className="mt-1 text-sm text-navy-500">
                Answers are grounded in your authorized Hirevora data and platform documentation.
              </p>
              <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                {suggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isDemo || isSending}
                    title={isDemo ? "Read-only in demo" : undefined}
                    onClick={() => void submitMessage(prompt)}
                    className="rounded-lg border border-surface-border bg-surface-subtle p-3 text-left text-sm text-navy-700 transition-colors hover:border-accent-300 hover:bg-accent-50/50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4">
              {messages.map((msg) => {
                const isUser = msg.sender === "USER";
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex gap-3",
                      isUser ? "justify-end" : "justify-start"
                    )}
                  >
                    {!isUser && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-600">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}

                    <div
                      className={cn(
                        "max-w-[85%] rounded-xl px-4 py-3 text-sm",
                        isUser
                          ? "bg-navy-900 text-white"
                          : "border border-surface-border bg-surface-subtle text-navy-800"
                      )}
                    >
                      <p className="whitespace-pre-wrap break-words leading-relaxed">
                        {msg.content}
                      </p>

                      {!isUser && msg.insufficientContext && (
                        <div
                          role="note"
                          className="mt-3 flex items-start gap-2 rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-xs text-warning-800"
                        >
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-600" />
                          <span>
                            Insufficient context: some requested details were not available in your authorized Hirevora records or retrieved documents.
                          </span>
                        </div>
                      )}

                      {!isUser && msg.citations && msg.citations.length > 0 && (
                        <div className="mt-3 border-t border-surface-border/70 pt-2.5">
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-navy-500">
                            Sources
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.citations.map((citation) => {
                              const path = getValidatedCitationPath(citation, role);
                              const label = `${citation.title} (${formatSourceTypeLabel(citation.sourceType)})`;
                              return path ? (
                                <Link
                                  key={citation.chunkId}
                                  to={path}
                                  className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-white px-2 py-1 text-xs font-medium text-accent-700 hover:bg-accent-50"
                                >
                                  <FileText className="h-3 w-3 shrink-0" />
                                  <span>{label}</span>
                                </Link>
                              ) : (
                                <span
                                  key={citation.chunkId}
                                  className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-white px-2 py-1 text-xs text-navy-600"
                                >
                                  <FileText className="h-3 w-3 shrink-0 text-navy-400" />
                                  <span>{label}</span>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {isUser && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-100 text-navy-700">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                );
              })}

              {isSending && (
                <div className="flex gap-3" aria-live="polite">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-600">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-surface-border bg-surface-subtle px-4 py-3 text-sm text-navy-500">
                    <LoadingSpinner size="sm" />
                    <span>Thinking...</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Error banner */}
        {sendError && (
          <div
            role="alert"
            className="mx-4 mb-2 flex items-center justify-between gap-3 rounded-lg border border-danger-200 bg-danger-50 px-3 py-2 text-xs text-danger-700"
          >
            <span>{sendError}</span>
            {lastFailedMessage && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void submitMessage(lastFailedMessage)}
                disabled={isSending}
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </Button>
            )}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-surface-border bg-white p-3 sm:p-4"
        >
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isDemo
                  ? "AI chat is unavailable in read-only demo sessions."
                  : "Ask a question about jobs, skills, applications, or platform policies..."
              }
              aria-label="Message assistant"
              rows={2}
              maxLength={2000}
              disabled={isDemo || isSending}
              className="focus-ring flex-1 resize-none rounded-lg border border-surface-border bg-surface-subtle px-3 py-2 text-sm text-navy-900 placeholder:text-navy-400 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <Button
              type="submit"
              disabled={isDemo || !input.trim() || isSending}
              isLoading={isSending}
              title={isDemo ? "Read-only in demo" : undefined}
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
