import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  History,
  Image as ImageIcon,
  LayoutGrid,
  MessageSquare,
  Plus,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';

type AssistantId = 'ai-chat' | 'coder' | 'designer' | 'writer';
type MobileTab = 'dashboard' | 'chat' | 'history' | 'guide';

interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  base64Data: string;
  previewUrl: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  imageUrl?: string;
  attachments?: ChatAttachment[];
  timestamp: number;
}

interface ChatSession {
  id: string;
  assistantId: AssistantId;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

const ASSISTANTS: { id: AssistantId; name: string; desc: string }[] = [
  { id: 'ai-chat', name: 'AI Chat', desc: 'General questions, ideas & daily help' },
  { id: 'coder', name: 'Code Studio', desc: 'Debugging, web & mobile code' },
  { id: 'designer', name: 'Design & Brand', desc: 'Layouts, UI ideas & visual direction' },
  { id: 'writer', name: 'Writing Studio', desc: 'Essays, scripts, lyrics & drafting' },
];

const ASSISTANT_MAP: Record<AssistantId, { name: string; desc: string }> = {
  'ai-chat': ASSISTANTS[0],
  coder: ASSISTANTS[1],
  designer: ASSISTANTS[2],
  writer: ASSISTANTS[3],
};

const STORAGE_KEY = 'zl_ai_sessions_v1';

function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSessions(sessions: ChatSession[]) {
  try {
    const lightSessions = sessions.map((s) => ({
      ...s,
      messages: s.messages.map((m) => ({
        ...m,
        imageUrl: m.imageUrl?.startsWith('data:') ? undefined : m.imageUrl,
        attachments: m.attachments?.map(({ previewUrl: _p, base64Data: _b, ...rest }) => ({
          ...rest,
          base64Data: '',
          previewUrl: '',
        })),
      })),
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lightSessions));
  } catch {
    // ignore storage errors
  }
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

function fileToAttachment(file: File): Promise<ChatAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64Data = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        id: crypto.randomUUID(),
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        base64Data,
        previewUrl: result,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function isImageGenerationRequest(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return (
    lower.startsWith('generate image') ||
    lower.startsWith('create image') ||
    lower.startsWith('draw ') ||
    lower.startsWith('make an image') ||
    lower.includes('ምስል ስራ') ||
    lower.includes('ምስል ፍጠር') ||
    lower.includes('ስዕል ስራ') ||
    lower.includes('ስዕል ፍጠር') ||
    lower.includes('ፍጠርልኝ') ||
    lower.includes('ስራልኝ')
  );
}

export default function App() {
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadSessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<MobileTab>('dashboard');
  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const ensureOrCreateSession = (assistantId: AssistantId): ChatSession => {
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
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setErrorMessage(null);
    const created = createEmptySession(assistantId);
    setSessions((prev) => [created, ...prev]);
    setActiveSessionId(created.id);
    setActiveTab('chat');
  };

  const handlePickImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    try {
      const att = await fileToAttachment(file);
      setAttachments([att]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to attach image.');
    }
    e.target.value = '';
  };

  const handleSendMessage = async (
    targetSession: ChatSession,
    textToSend: string,
    currentAttachments: ChatAttachment[] = []
  ) => {
    const trimmed = textToSend.trim();
    if ((!trimmed && currentAttachments.length === 0) || isStreaming) return;

    const now = Date.now();
    const displayText = trimmed || 'ይህንን ምስል ተንትንና ምን እንደሆነ ንገረኝ።';

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: displayText,
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
      timestamp: now,
    };
    const modelMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'model',
      text: '',
      timestamp: now + 1,
    };

    const nextTitle =
      targetSession.messages.length === 0
        ? displayText.length > 48
          ? `${displayText.slice(0, 48)}...`
          : displayText
        : targetSession.title;

    const history = [...targetSession.messages, userMsg];

    setSessions((prev) =>
      prev.map((s) =>
        s.id === targetSession.id
          ? { ...s, title: nextTitle, updatedAt: now, messages: [...history, modelMsg] }
          : s
      )
    );
    setInputText('');
    setAttachments([]);
    setIsStreaming(true);
    setErrorMessage(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      // Image Generation flow
      if (currentAttachments.length === 0 && isImageGenerationRequest(trimmed)) {
        const res = await fetch('/api/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: trimmed }),
          signal: controller.signal,
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || `Image generation failed (${res.status})`);
        }

        const imageUrl =
          data?.imageUrl || (data?.base64Image ? `data:image/png;base64,${data.base64Image}` : '');
        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSession.id
              ? {
                  ...s,
                  updatedAt: Date.now(),
                  messages: s.messages.map((m) =>
                    m.id === modelMsg.id
                      ? {
                          ...m,
                          text: data?.message || 'ምስሉ ተፈጥሯል፦',
                          imageUrl: imageUrl || undefined,
                        }
                      : m
                  ),
                }
              : s
          )
        );
        return;
      }

      // Chat & Vision flow
      const payloadMessages = history.map((m) => ({
        role: m.role,
        text: m.text,
        attachments: m.attachments
          ?.filter((a) => a.base64Data)
          .map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            base64Data: a.base64Data,
          })),
      }));

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assistantId: targetSession.assistantId,
          messages: payloadMessages,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let errText = `Request failed (${response.status})`;
        try {
          const j = await response.json();
          if (j?.error) errText = j.error;
        } catch {
          // ignore
        }
        throw new Error(errText);
      }

      if (!response.body) {
        throw new Error('No response stream available.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() ?? '';

        for (const raw of parts) {
          for (const line of raw.split(/\r?\n/)) {
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const parsed = JSON.parse(jsonStr);
              if (parsed.error) throw new Error(parsed.error);
              if (parsed.text) {
                setSessions((prev) =>
                  prev.map((s) =>
                    s.id === targetSession.id
                      ? {
                          ...s,
                          updatedAt: Date.now(),
                          messages: s.messages.map((m) =>
                            m.id === modelMsg.id ? { ...m, text: m.text + parsed.text } : m
                          ),
                        }
                      : s
                  )
                );
              }
            } catch {
              // ignore malformed chunk
            }
          }
        }
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setErrorMessage(err instanceof Error ? err.message : 'Connection error');
      }
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeSessionId === id) {
      setActiveSessionId(null);
      setActiveTab('dashboard');
    }
  };

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-[#0A0D12] text-[#F1F5F9] overflow-hidden">
      <header className="h-12 shrink-0 px-3 border-b border-white/[0.08] bg-[#0D1118] flex items-center justify-between">
        {activeTab === 'chat' ? (
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="h-10 px-2 rounded-lg flex items-center gap-1 text-slate-300 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-xs">Back</span>
          </button>
        ) : (
          <span className="font-bold text-base text-white pl-1">ZL AI</span>
        )}

        <span className="text-sm font-semibold text-slate-200 truncate">
          {activeTab === 'dashboard'
            ? 'Dashboard'
            : activeTab === 'history'
              ? 'History'
              : activeTab === 'guide'
                ? 'Test Guide'
                : activeSession
                  ? ASSISTANT_MAP[activeSession.assistantId].name
                  : 'AI Chat'}
        </span>

        <button
          type="button"
          onClick={() => handleNewChat()}
          className="h-9 px-2.5 rounded-lg bg-teal-500 text-slate-950 text-xs font-semibold flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          New
        </button>
      </header>

      {activeTab === 'chat' && activeSession ? (
        <main className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {activeSession.messages.length === 0 && (
              <div className="text-center text-slate-400 text-sm mt-10 space-y-1">
                <div>
                  Start chatting with{' '}
                  <strong className="text-white">{ASSISTANT_MAP[activeSession.assistantId].name}</strong>.
                </div>
                <div className="text-xs text-slate-500">
                  ምስል መላክ ወይም &ldquo;ምስል ስራ፡ ...&rdquo; በማለት ምስል መፍጠር ትችላለህ።
                </div>
              </div>
            )}
            {activeSession.messages.map((msg) => (
              <div
                key={msg.id}
                className={`p-3 rounded-2xl max-w-[88%] text-sm whitespace-pre-wrap space-y-2 ${
                  msg.role === 'user'
                    ? 'ml-auto bg-teal-500/20 text-teal-100 border border-teal-500/30'
                    : 'mr-auto bg-[#121822] text-slate-100 border border-white/[0.07]'
                }`}
              >
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {msg.attachments.map((att) =>
                      att.previewUrl ? (
                        <img
                          key={att.id}
                          src={att.previewUrl}
                          alt={att.name}
                          className="max-h-44 rounded-xl object-cover border border-white/10"
                        />
                      ) : (
                        <span key={att.id} className="text-xs text-teal-300">
                          [{att.name}]
                        </span>
                      )
                    )}
                  </div>
                )}

                {msg.text && <div>{msg.text}</div>}

                {msg.imageUrl && (
                  <img
                    src={msg.imageUrl}
                    alt="Generated AI result"
                    className="max-h-72 rounded-xl object-contain border border-white/10 bg-black/30"
                  />
                )}

                {!msg.text && !msg.imageUrl && msg.role === 'model' && isStreaming ? '...' : null}
              </div>
            ))}
            {errorMessage && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs">
                {errorMessage}
              </div>
            )}
          </div>

          {attachments.length > 0 && (
            <div className="px-3 py-2 border-t border-white/[0.06] bg-[#0D1118] flex items-center gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#141B26] border border-white/[0.08] text-xs text-slate-200"
                >
                  {att.previewUrl && (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="w-8 h-8 rounded object-cover"
                    />
                  )}
                  <span className="truncate max-w-[140px]">{att.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendMessage(activeSession, inputText, attachments);
            }}
            className="p-3 border-t border-white/[0.08] bg-[#0D1118] flex items-center gap-2"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePickImage}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isStreaming}
              aria-label="Attach image"
              className="h-11 px-3 rounded-xl bg-[#141B26] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center shrink-0"
            >
              <ImageIcon className="w-4 h-4 text-teal-400" />
            </button>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Write a message or ask for an image..."
              className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#141B26] border border-white/[0.08] text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-400"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={() => abortControllerRef.current?.abort()}
                className="h-11 px-3.5 rounded-xl bg-red-500/80 text-white flex items-center justify-center shrink-0"
              >
                <Square className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                className="h-11 px-3.5 rounded-xl bg-teal-500 text-slate-950 font-semibold flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </form>
        </main>
      ) : (
        <main className="flex-1 min-h-0 overflow-y-auto p-4 pb-20 space-y-4">
          {activeTab === 'dashboard' && (
            <div className="space-y-4 max-w-2xl mx-auto">
              <div>
                <h1 className="text-lg font-bold text-white">ZL AI Workspace</h1>
                <p className="text-xs text-slate-400">Choose an assistant to start.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ASSISTANTS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => handleSelectAssistant(a.id)}
                    className="p-4 rounded-2xl bg-[#111722] border border-white/[0.07] hover:border-teal-500/40 text-left transition-colors"
                  >
                    <div className="text-sm font-semibold text-white">{a.name}</div>
                    <div className="text-xs text-slate-400 mt-1">{a.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-2.5 max-w-2xl mx-auto">
              {sessions.length === 0 ? (
                <p className="text-sm text-slate-400 text-center mt-8">No saved chats yet.</p>
              ) : (
                sessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-[#111722] border border-white/[0.07] flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenSession(s.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="text-sm font-medium text-white truncate">{s.title}</div>
                      <div className="text-xs text-slate-400">{ASSISTANT_MAP[s.assistantId].name}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSession(s.id)}
                      className="p-2 text-slate-400 hover:text-red-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'guide' && (
            <div className="space-y-3 max-w-2xl mx-auto">
              <h1 className="text-base font-bold text-white">Quick Test</h1>
              <p className="text-xs text-slate-400">
                Click below to open AI Chat and send a test message.
              </p>
              <button
                type="button"
                onClick={() => {
                  const s = ensureOrCreateSession('ai-chat');
                  setActiveTab('chat');
                  void handleSendMessage(s, 'Hello! Give me a quick intro.');
                }}
                className="px-4 py-2.5 rounded-xl bg-teal-500 text-slate-950 text-xs font-semibold"
              >
                Run Sample Test
              </button>
            </div>
          )}
        </main>
      )}

      {activeTab !== 'chat' && (
        <nav className="fixed bottom-0 left-0 right-0 h-14 bg-[#0D1118] border-t border-white/[0.08] grid grid-cols-4 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
              activeTab === 'dashboard' ? 'text-teal-400' : 'text-slate-400'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => {
              ensureOrCreateSession('ai-chat');
              setActiveTab('chat');
            }}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] text-slate-400"
          >
            <MessageSquare className="w-4 h-4" />
            Chat
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
              activeTab === 'history' ? 'text-teal-400' : 'text-slate-400'
            }`}
          >
            <History className="w-4 h-4" />
            History
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
              activeTab === 'guide' ? 'text-teal-400' : 'text-slate-400'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Test Guide
          </button>
        </nav>
      )}
    </div>
  );
}
