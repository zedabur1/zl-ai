import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  History,
  LayoutGrid,
  MessageSquare,
  Plus,
} from 'lucide-react';
import { AssistantIcon } from './components/AssistantIcon';
import { ChatView } from './components/ChatView';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { ASSISTANTS, ASSISTANT_MAP } from './data/assistants';
import type {
  AssistantId,
  ChatMessage,
  ChatSession,
  FileAttachment,
  MobileTab,
} from './types/assistant';
import {
  loadActiveSessionId,
  loadSessions,
  saveActiveSessionId,
  saveSessions,
} from './utils/storage';

function TestGuideView({
  onLaunchSampleTest,
}: {
  onLaunchSampleTest: (assistantId: AssistantId, prompt: string) => void;
}) {
  return (
    <div className="p-5 pb-24 max-w-2xl mx-auto space-y-4">
      <h1 className="text-lg font-semibold text-white">Test Guide</h1>
      <p className="text-sm text-slate-400">
        Quick test prompts to verify your ZL AI assistants.
      </p>
      <button
        type="button"
        onClick={() =>
          onLaunchSampleTest('ai-chat', 'Hello! Give me a quick summary of what you can do.')
        }
        className="px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-sm font-semibold transition-colors"
      >
        Run Sample AI Chat Test
      </button>
    </div>
  );
}

function createEmptySession(assistantId: AssistantId): ChatSession {
  const now = Date.now();

  return {
    id: crypto.randomUUID(),
    assistantId,
    title: `${ASSISTANT_MAP[assistantId].name} Session`,
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

function deriveSessionTitle(
  text: string,
  attachments: FileAttachment[],
  fallback: string
): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();

  if (cleaned.length > 0) {
    return cleaned.length > 52
      ? `${cleaned.slice(0, 52)}...`
      : cleaned;
  }

  if (attachments.length > 0) {
    return `Analyze ${attachments[0].name}`;
  }

  return fallback;
}

export default function App() {
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadSessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    () => loadActiveSessionId()
  );
  const [activeTab, setActiveTab] = useState<MobileTab>('dashboard');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveActiveSessionId(activeSessionId);
  }, [activeSessionId]);

  const activeSession = useMemo(() => {
    if (!activeSessionId) return null;

    return sessions.find((session) => session.id === activeSessionId) ?? null;
  }, [sessions, activeSessionId]);

  const cancelCurrentStream = () => {
    const controller = abortControllerRef.current;

    if (controller) {
      abortControllerRef.current = null;
      controller.abort();
    }

    setIsStreaming(false);
  };

  const ensureOrCreateSession = (assistantId: AssistantId): ChatSession => {
    const existingEmpty = sessions.find(
      (session) =>
        session.assistantId === assistantId &&
        session.messages.length === 0
    );

    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      return existingEmpty;
    }

    const created = createEmptySession(assistantId);

    setSessions((previous) => [created, ...previous]);
    setActiveSessionId(created.id);

    return created;
  };

  const handleSelectAssistant = (assistantId: AssistantId) => {
    if (isStreaming) return;

    setErrorMessage(null);
    ensureOrCreateSession(assistantId);
    setActiveTab('chat');
  };

  const handleOpenSession = (sessionId: string) => {
    if (isStreaming) return;

    setErrorMessage(null);
    setActiveSessionId(sessionId);
    setActiveTab('chat');
  };

  const handleNewChat = (
    assistantId: AssistantId = activeSession?.assistantId ?? 'ai-chat'
  ) => {
    cancelCurrentStream();
    setErrorMessage(null);

    const created = createEmptySession(assistantId);

    setSessions((previous) => [created, ...previous]);
    setActiveSessionId(created.id);
    setActiveTab('chat');
  };

  const handleSwitchAssistantInChat = (nextId: AssistantId) => {
    if (isStreaming) return;

    setErrorMessage(null);

    if (activeSession && activeSession.messages.length === 0) {
      setSessions((previous) =>
        previous.map((session) =>
          session.id === activeSession.id
            ? {
                ...session,
                assistantId: nextId,
                title: `${ASSISTANT_MAP[nextId].name} Session`,
              }
            : session
        )
      );
    } else {
      ensureOrCreateSession(nextId);
    }
  };

  const streamGeminiResponse = async (
    sessionId: string,
    assistantId: AssistantId,
    historyForRequest: ChatMessage[],
    modelMessageId: string
  ) => {
    abortControllerRef.current?.abort();

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsStreaming(true);
    setErrorMessage(null);

    const processEvent = (rawEvent: string) => {
      const lines = rawEvent.split(/\r?\n/);

      for (const line of lines) {
        if (!line.startsWith('data:')) continue;

        const jsonString = line.slice(5).trim();
        if (!jsonString) continue;

        let parsed: {
          text?: string;
          error?: string;
          done?: boolean;
        };

        try {
          parsed = JSON.parse(jsonString);
        } catch {
          continue;
        }

        if (parsed.error) {
          throw new Error(parsed.error);
        }

        if (parsed.text) {
          const delta = parsed.text;

          setSessions((previous) =>
            previous.map((session) => {
              if (session.id !== sessionId) return session;

              return {
                ...session,
                updatedAt: Date.now(),
                messages: session.messages.map((message) =>
                  message.id === modelMessageId
                    ? { ...message, text: message.text + delta }
                    : message
                ),
              };
            })
          );
        }
      }
    };

    try {
      const payloadMessages = historyForRequest.map((message) => ({
        role: message.role,
        text: message.text,
        attachments: message.attachments?.map((attachment) => ({
          name: attachment.name,
          mimeType: attachment.mimeType,
          base64Data: attachment.base64Data,
          textContent: attachment.textContent,
        })),
      }));

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          assistantId,
          messages: payloadMessages,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let serverError = `Request failed with status ${response.status}.`;

        try {
          const errorJson = (await response.json()) as {
            error?: string;
          };

          if (errorJson.error) {
            serverError = errorJson.error;
          }
        } catch {
          // The server did not return JSON.
        }

        throw new Error(serverError);
      }

      if (!response.body) {
        throw new Error('Streaming response body was unavailable.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();

        if (done) break;
        if (controller.signal.aborted) break;

        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() ?? '';

        for (const event of events) {
          if (controller.signal.aborted) break;
          processEvent(event);
        }
      }

      if (!controller.signal.aborted) {
        buffer += decoder.decode();

        if (buffer.trim()) {
          processEvent(buffer);
        }
      }
    } catch (error) {
      const isAbort =
        error instanceof Error &&
        (error.name === 'AbortError' || controller.signal.aborted);

      if (!isAbort && abortControllerRef.current === controller) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to reach the AI service.';

        setErrorMessage(message);

        setSessions((previous) =>
          previous.map((session) => {
            if (session.id !== sessionId) return session;

            return {
              ...session,
              messages: session.messages.filter(
                (message) =>
                  !(
                    message.id === modelMessageId &&
                    message.text.trim() === ''
                  )
              ),
            };
          })
        );
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsStreaming(false);
      }
    }
  };

  const handleSendMessageInSession = (
    targetSession: ChatSession,
    text: string,
    attachments: FileAttachment[]
  ) => {
    if (isStreaming) return;

    const now = Date.now();

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text:
        text ||
        (attachments.length > 0 ? 'Analyze attached file(s)' : ''),
      timestamp: now,
      attachments: attachments.length > 0 ? attachments : undefined,
    };

    const modelMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'model',
      text: '',
      timestamp: now + 1,
    };

    const isFirstMessage = targetSession.messages.length === 0;

    const nextTitle = isFirstMessage
      ? deriveSessionTitle(text, attachments, targetSession.title)
      : targetSession.title;

    const updatedHistory = [
      ...targetSession.messages,
      userMessage,
    ];

    const nextSession: ChatSession = {
      ...targetSession,
      title: nextTitle,
      updatedAt: now,
      messages: [...updatedHistory, modelMessage],
    };

    setSessions((previous) => {
      const exists = previous.some(
        (session) => session.id === targetSession.id
      );

      if (!exists) {
        return [nextSession, ...previous];
      }

      return previous.map((session) =>
        session.id === targetSession.id ? nextSession : session
      );
    });

    void streamGeminiResponse(
      targetSession.id,
      targetSession.assistantId,
      updatedHistory,
      modelMessage.id
    );
  };

  const handleQuickStartPrompt = (
    assistantId: AssistantId,
    prompt: string
  ) => {
    if (isStreaming) return;

    setErrorMessage(null);

    const created = createEmptySession(assistantId);

    setActiveSessionId(created.id);
    setActiveTab('chat');

    handleSendMessageInSession(created, prompt, []);
  };

  const handleRetryLast = () => {
    if (!activeSession || isStreaming) return;

    const messages = [...activeSession.messages];

    if (messages.length === 0) return;

    if (messages[messages.length - 1].role === 'model') {
      messages.pop();
    }

    if (messages.length === 0) return;

    const modelMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'model',
      text: '',
      timestamp: Date.now(),
    };

    setSessions((previous) =>
      previous.map((session) =>
        session.id === activeSession.id
          ? {
              ...session,
              updatedAt: Date.now(),
              messages: [...messages, modelMessage],
            }
          : session
      )
    );

    void streamGeminiResponse(
      activeSession.id,
      activeSession.assistantId,
      messages,
      modelMessage.id
    );
  };

  const handleStopStreaming = () => {
    cancelCurrentStream();
  };

  const handleToggleTaskInMessage = (
    messageId: string,
    lineIndex: number
  ) => {
    if (!activeSession) return;

    setSessions((previous) =>
      previous.map((session) => {
        if (session.id !== activeSession.id) return session;

        return {
          ...session,
          updatedAt: Date.now(),
          messages: session.messages.map((message) => {
            if (message.id !== messageId) return message;

            const lines = message.text.split('\n');
            const target = lines[lineIndex];

            if (!target) return message;

            if (/^(\s*[-*]\s+)\[ \](\s+.*)$/.test(target)) {
              lines[lineIndex] = target.replace(
                /^(\s*[-*]\s+)\[ \](\s+.*)$/,
                '$1[x]$2'
              );
            } else if (/^(\s*[-*]\s+)\[[xX]\](\s+.*)$/.test(target)) {
              lines[lineIndex] = target.replace(
                /^(\s*[-*]\s+)\[[xX]\](\s+.*)$/,
                '$1[ ]$2'
              );
            }

            return {
              ...message,
              text: lines.join('\n'),
            };
          }),
        };
      })
    );
  };

  const handleDeleteSession = (sessionId: string) => {
    setSessions((previous) =>
      previous.filter((session) => session.id !== sessionId)
    );

    if (activeSessionId === sessionId) {
      cancelCurrentStream();
      setActiveSessionId(null);
      setActiveTab('dashboard');
    }
  };

  const handleClearAllSessions = () => {
    cancelCurrentStream();
    setSessions([]);
    setActiveSessionId(null);
    setActiveTab('dashboard');
    setErrorMessage(null);
  };

  const handleOpenChatTab = () => {
    if (!activeSession) {
      ensureOrCreateSession('ai-chat');
    }

    setActiveTab('chat');
  };

  const recentSidebarSessions = useMemo(
    () =>
      [...sessions]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 6),
    [sessions]
  );

  const mobileHeaderTitle =
    activeTab === 'dashboard'
      ? 'Dashboard'
      : activeTab === 'history'
        ? 'History'
        : activeTab === 'guide'
          ? 'Test Guide'
          : activeSession
            ? ASSISTANT_MAP[activeSession.assistantId].name
            : 'AI Chat';

  return (
    <div className="h-[100dvh] w-full flex bg-[#0A0D12] text-[#F1F5F9] overflow-hidden">
      <aside className="hidden lg:flex w-[272px] shrink-0 flex-col bg-[#0D1118] border-r border-white/[0.07]">
        <div className="h-14 px-5 flex items-center justify-between border-b border-white/[0.07] shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-teal-300 transition-colors"
          >
            ZL AI
          </button>

          <button
            type="button"
            onClick={() => handleNewChat()}
            className="min-h-[36px] px-3 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            New Chat
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-6">
          <nav aria-label="Primary sections" className="space-y-1">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'dashboard'
                  ? 'bg-white/[0.08] text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
              Dashboard
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`w-full min-h-[40px] px-3 rounded-xl flex items-center justify-between gap-2 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'history'
                  ? 'bg-white/[0.08] text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <History className="w-4 h-4 shrink-0" aria-hidden="true" />
                History
              </span>

              {sessions.length > 0 && (
                <span className="text-xs text-slate-500 tabular-nums">
                  {sessions.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'guide'
                  ? 'bg-white/[0.08] text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
              How to Test
            </button>
          </nav>

          <div>
            <p className="px-3 mb-2 text-xs font-medium text-slate-500">
              Assistant Studios
            </p>

            <div className="space-y-0.5">
              {ASSISTANTS.map((assistant) => {
                const isSelected =
                  activeTab === 'chat' &&
                  activeSession?.assistantId === assistant.id;

                return (
                  <button
                    key={assistant.id}
                    type="button"
                    onClick={() => handleSelectAssistant(assistant.id)}
                    className={`w-full min-h-[38px] px-3 rounded-xl flex items-center gap-2.5 text-[13px] transition-colors text-left ${
                      isSelected
                        ? 'bg-teal-500/15 text-teal-300 font-medium'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <AssistantIcon
                      id={assistant.id}
                      className={`w-4 h-4 shrink-0 ${
                        isSelected ? 'text-teal-400' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{assistant.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {recentSidebarSessions.length > 0 && (
            <div>
              <p className="px-3 mb-2 text-xs font-medium text-slate-500">
                Recent Chats
              </p>

              <div className="space-y-0.5">
                {recentSidebarSessions.map((session) => {
                  const isSelected =
                    activeTab === 'chat' &&
                    activeSessionId === session.id;

                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => handleOpenSession(session.id)}
                      className={`w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2 text-xs transition-colors text-left ${
                        isSelected
                          ? 'bg-white/[0.08] text-white font-medium'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="truncate">{session.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col h-[100dvh]">
        <header className="hidden lg:flex h-14 shrink-0 px-8 border-b border-white/[0.07] items-center justify-between gap-8 bg-[#0A0D12]">
          <span className="font-display text-sm font-semibold text-white whitespace-nowrap shrink-0">
            {activeTab === 'dashboard'
              ? 'ZL AI Dashboard'
              : activeTab === 'history'
                ? 'Message History'
                : activeTab === 'guide'
                  ? 'Testing & Verification'
                  : activeSession
                    ? ASSISTANT_MAP[activeSession.assistantId].name
                    : 'ZL AI Chat'}
          </span>

          <nav
            aria-label="Top navigation"
            className="flex items-center gap-6 text-sm text-slate-400"
          >
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'dashboard'
                  ? 'text-white font-medium underline underline-offset-8 decoration-teal-400'
                  : ''
              }`}
            >
              Dashboard
            </button>

            <button
              type="button"
              onClick={handleOpenChatTab}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'chat'
                  ? 'text-white font-medium underline underline-offset-8 decoration-teal-400'
                  : ''
              }`}
            >
              Active Chat
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'history'
                  ? 'text-white font-medium underline underline-offset-8 decoration-teal-400'
                  : ''
              }`}
            >
              History
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'guide'
                  ? 'text-white font-medium underline underline-offset-8 decoration-teal-400'
                  : ''
              }`}
            >
              Test Guide
            </button>
          </nav>

          <button
            type="button"
            onClick={() => handleNewChat()}
            className="min-h-[38px] px-4 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            New Session
          </button>
        </header>

        <header className="lg:hidden h-12 shrink-0 px-3 border-b border-white/[0.07] bg-[#0A0D12]/95 backdrop-blur-md flex items-center justify-between gap-2">
          {activeTab === 'chat' ? (
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              aria-label="Back to dashboard"
              className="min-h-[44px] min-w-[44px] -ml-1 rounded-xl flex items-center justify-center text-slate-300 hover:text-white"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
          ) : (
            <span className="font-display text-base font-bold tracking-tight text-white pl-1 whitespace-nowrap shrink-0">
              ZL AI
            </span>
          )}

          <span className="text-sm font-semibold text-slate-200 truncate">
            {mobileHeaderTitle}
          </span>

          {activeTab === 'chat' ? (
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              aria-label="Open message history"
              className="min-h-[44px] min-w-[44px] -mr-1 rounded-xl flex items-center justify-center text-slate-300 hover:text-white"
            >
              <History className="w-5 h-5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNewChat()}
              aria-label="New chat"
              className="min-h-[44px] min-w-[44px] -mr-1 rounded-xl flex items-center justify-center text-teal-400 hover:text-teal-300"
            >
              <Plus className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </header>

        {activeTab === 'chat' && activeSession ? (
          <main className="flex-1 min-h-0 flex flex-col">
            <ChatView
              session={activeSession}
              isStreaming={isStreaming}
              errorMessage={errorMessage}
              onSendMessage={(text, attachments) =>
                handleSendMessageInSession(
                  activeSession,
                  text,
                  attachments
                )
              }
              onStopStreaming={handleStopStreaming}
              onRetryLast={handleRetryLast}
              onSwitchAssistant={handleSwitchAssistantInChat}
              onNewChat={() => handleNewChat(activeSession.assistantId)}
              onToggleTaskInMessage={handleToggleTaskInMessage}
            />
          </main>
        ) : (
          <main className="flex-1 min-h-0 overflow-y-auto">
            {activeTab === 'dashboard' && (
              <DashboardView
                sessions={sessions}
                onSelectAssistant={handleSelectAssistant}
                onQuickStartPrompt={handleQuickStartPrompt}
                onOpenSession={handleOpenSession}
                onOpenGuide={() => setActiveTab('guide')}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                sessions={sessions}
                activeSessionId={activeSessionId}
                onOpenSession={handleOpenSession}
                onDeleteSession={handleDeleteSession}
                onClearAll={handleClearAllSessions}
                onStartNewChat={(id) => handleNewChat(id)}
              />
            )}

            {activeTab === 'guide' && (
              <TestGuideView
                onLaunchSampleTest={handleQuickStartPrompt}
              />
            )}
          </main>
        )}

        {activeTab !== 'chat' && (
          <nav
            aria-label="Mobile bottom navigation"
            className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0D1118]/95 backdrop-blur-md border-t border-white/[0.08] pb-safe"
          >
            <div className="grid grid-cols-4 h-14 items-center">
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  activeTab === 'dashboard'
                    ? 'text-teal-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight">
                  Dashboard
                </span>
              </button>

              <button
                type="button"
                onClick={handleOpenChatTab}
                className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-slate-400 hover:text-slate-200 transition-colors"
              >
                <MessageSquare className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight">
                  Chat
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  activeTab === 'history'
                    ? 'text-teal-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <History className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight">
                  History
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('guide')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  activeTab === 'guide'
                    ? 'text-teal-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <BookOpen className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight">
                  Test Guide
                </span>
              </button>
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}
