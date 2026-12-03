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
import { TestGuideView } from './components/TestGuideView';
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

function deriveSessionTitle(text: string, attachments: FileAttachment[], fallback: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length > 0) {
    return cleaned.length > 52 ? `${cleaned.slice(0, 52)}...` : cleaned;
  }
  if (attachments.length > 0) {
    return `Analyze ${attachments[0].name}`;
  }
  return fallback;
}

export default function App() {
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadSessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => loadActiveSessionId());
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
    return sessions.find((s) => s.id === activeSessionId) ?? null;
  }, [sessions, activeSessionId]);

  const ensureOrCreateSession = (assistantId: AssistantId): ChatSession => {
    // Reuse an empty session for the same assistant if available
    const existingEmpty = sessions.find(
      (s) => s.assistantId === assistantId && s.messages.length === 0
    );
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      return existingEmpty;
    }
    const created = createEmptySession(assistantId);
    setSessions((prev) => [created, ...prev]);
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

  const handleNewChat = (assistantId: AssistantId = activeSession?.assistantId ?? 'ai-chat') => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
      setIsStreaming(false);
    }
    setErrorMessage(null);
    const created = createEmptySession(assistantId);
    setSessions((prev) => [created, ...prev]);
    setActiveSessionId(created.id);
    setActiveTab('chat');
  };

  const handleSwitchAssistantInChat = (nextId: AssistantId) => {
    if (isStreaming) return;
    setErrorMessage(null);
    if (activeSession && activeSession.messages.length === 0) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                assistantId: nextId,
                title: `${ASSISTANT_MAP[nextId].name} Session`,
              }
            : s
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

    try {
      const payloadMessages = historyForRequest.map((m) => ({
        role: m.role,
        text: m.text,
        attachments: m.attachments?.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          base64Data: a.base64Data,
          textContent: a.textContent,
        })),
      }));

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assistantId,
          messages: payloadMessages,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let serverError = `Request failed with status ${response.status}.`;
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) serverError = errJson.error;
        } catch {
          // Ignore non-JSON error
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

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const rawEvent of events) {
          const lines = rawEvent.split('\n');
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            let parsed: { text?: string; error?: string; done?: boolean };
            try {
              parsed = JSON.parse(jsonStr) as { text?: string; error?: string; done?: boolean };
            } catch {
              continue;
            }

            if (parsed.error) {
              throw new Error(parsed.error);
            }

            if (parsed.text) {
              const delta = parsed.text;
              setSessions((prev) =>
                prev.map((s) => {
                  if (s.id !== sessionId) return s;
                  return {
                    ...s,
                    updatedAt: Date.now(),
                    messages: s.messages.map((m) =>
                      m.id === modelMessageId ? { ...m, text: m.text + delta } : m
                    ),
                  };
                })
              );
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // User stopped generation cleanly
      } else {
        const message = err instanceof Error ? err.message : 'Unable to reach Gemini service.';
        setErrorMessage(message);
        // Remove empty model placeholder if nothing streamed yet
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== sessionId) return s;
            return {
              ...s,
              messages: s.messages.filter((m) => !(m.id === modelMessageId && m.text.trim() === '')),
            };
          })
        );
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleSendMessageInSession = (
    targetSession: ChatSession,
    text: string,
    attachments: FileAttachment[]
  ) => {
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: text || (attachments.length > 0 ? `Analyze attached file(s)` : ''),
      timestamp: now,
      attachments: attachments.length > 0 ? attachments : undefined,
    };

    const modelMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'model',
      text: '',
      timestamp: now + 1,
    };

    const isFirstMessage = targetSession.messages.length === 0;
    const nextTitle = isFirstMessage
      ? deriveSessionTitle(text, attachments, targetSession.title)
      : targetSession.title;

    const updatedHistory = [...targetSession.messages, userMsg];

    setSessions((prev) => {
      const exists = prev.some((s) => s.id === targetSession.id);
      const nextSession: ChatSession = {
        ...targetSession,
        title: nextTitle,
        updatedAt: now,
        messages: [...updatedHistory, modelMsg],
      };
      if (!exists) {
        return [nextSession, ...prev];
      }
      return prev.map((s) => (s.id === targetSession.id ? nextSession : s));
    });

    void streamGeminiResponse(targetSession.id, targetSession.assistantId, updatedHistory, modelMsg.id);
  };

  const handleQuickStartPrompt = (assistantId: AssistantId, prompt: string) => {
    if (isStreaming) return;
    setErrorMessage(null);
    const created = createEmptySession(assistantId);
    setActiveSessionId(created.id);
    setActiveTab('chat');
    handleSendMessageInSession(created, prompt, []);
  };

  const handleRetryLast = () => {
    if (!activeSession || isStreaming) return;
    const msgs = [...activeSession.messages];
    if (msgs.length === 0) return;
    // Remove trailing model response if present
    if (msgs[msgs.length - 1].role === 'model') {
      msgs.pop();
    }
    if (msgs.length === 0) return;

    const modelMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'model',
      text: '',
      timestamp: Date.now(),
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, updatedAt: Date.now(), messages: [...msgs, modelMsg] }
          : s
      )
    );

    void streamGeminiResponse(activeSession.id, activeSession.assistantId, msgs, modelMsg.id);
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
  };

  const handleToggleTaskInMessage = (messageId: string, lineIdx: number) => {
    if (!activeSession) return;
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSession.id) return s;
        return {
          ...s,
          updatedAt: Date.now(),
          messages: s.messages.map((m) => {
            if (m.id !== messageId) return m;
            const lines = m.text.split('\n');
            const target = lines[lineIdx];
            if (!target) return m;
            if (/^(\s*[-*]\s+)\[ \](\s+.*)$/.test(target)) {
              lines[lineIdx] = target.replace(/^(\s*[-*]\s+)\[ \](\s+.*)$/, '$1[x]$2');
            } else if (/^(\s*[-*]\s+)\[[xX]\](\s+.*)$/.test(target)) {
              lines[lineIdx] = target.replace(/^(\s*[-*]\s+)\[[xX]\](\s+.*)$/, '$1[ ]$2');
            }
            return { ...m, text: lines.join('\n') };
          }),
        };
      })
    );
  };

  const handleDeleteSession = (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (activeSessionId === sessionId) {
      setActiveSessionId(null);
    }
  };

  const handleClearAllSessions = () => {
    setSessions([]);
    setActiveSessionId(null);
  };

  const handleOpenChatTab = () => {
    if (!activeSession) {
      ensureOrCreateSession('ai-chat');
    }
    setActiveTab('chat');
  };

  const recentSidebarSessions = useMemo(
    () => [...sessions].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6),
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
      {/* Desktop Persistent Sidebar */}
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
          {/* Primary Workspace Nav */}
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
                <span className="text-xs text-slate-500 tabular-nums">{sessions.length}</span>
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

          {/* 9 Assistant Studios */}
          <div>
            <p className="px-3 mb-2 text-xs font-medium text-slate-500">Assistant Studios</p>
            <div className="space-y-0.5">
              {ASSISTANTS.map((assistant) => {
                const isSelected =
                  activeTab === 'chat' && activeSession?.assistantId === assistant.id;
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
                      className={`w-4 h-4 shrink-0 ${isSelected ? 'text-teal-400' : 'text-slate-400'}`}
                    />
                    <span className="truncate">{assistant.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recent Chats */}
          {recentSidebarSessions.length > 0 && (
            <div>
              <p className="px-3 mb-2 text-xs font-medium text-slate-500">Recent Chats</p>
              <div className="space-y-0.5">
                {recentSidebarSessions.map((s) => {
                  const isSelected = activeTab === 'chat' && activeSessionId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleOpenSession(s.id)}
                      className={`w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2 text-xs transition-colors text-left ${
                        isSelected
                          ? 'bg-white/[0.08] text-white font-medium'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="truncate">{s.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col h-[100dvh]">
        {/* Desktop 3-Zone Top Bar */}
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

          <nav aria-label="Top navigation" className="flex items-center gap-6 text-sm text-slate-400">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'dashboard' ? 'text-white font-medium underline underline-offset-8 decoration-teal-400' : ''
              }`}
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={handleOpenChatTab}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'chat' ? 'text-white font-medium underline underline-offset-8 decoration-teal-400' : ''
              }`}
            >
              Active Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'history' ? 'text-white font-medium underline underline-offset-8 decoration-teal-400' : ''
              }`}
            >
              History
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'guide' ? 'text-white font-medium underline underline-offset-8 decoration-teal-400' : ''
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

        {/* Mobile Compact Top App Bar (48px) */}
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

        {/* Viewport Body */}
        {activeTab === 'chat' && activeSession ? (
          <main className="flex-1 min-h-0 flex flex-col">
            <ChatView
              session={activeSession}
              isStreaming={isStreaming}
              errorMessage={errorMessage}
              onSendMessage={(text, attachments) =>
                handleSendMessageInSession(activeSession, text, attachments)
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
              <TestGuideView onLaunchSampleTest={handleQuickStartPrompt} />
            )}
          </main>
        )}

        {/* Mobile Thumb-Zone Bottom Tab Bar (hidden inside active chat so keyboard & composer own bottom zone) */}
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
                  activeTab === 'dashboard' ? 'text-teal-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight">Dashboard</span>
              </button>

              <button
                type="button"
                onClick={handleOpenChatTab}
                className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-slate-400 hover:text-slate-200 transition-colors"
              >
                <MessageSquare className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight">Chat</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  activeTab === 'history' ? 'text-teal-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <History className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight">History</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('guide')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  activeTab === 'guide' ? 'text-teal-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <BookOpen className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight">Test Guide</span>
              </button>
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}
