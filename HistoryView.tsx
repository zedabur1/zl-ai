import { useState } from 'react';
import { MessageSquare, Search, Trash2 } from 'lucide-react';
import { ASSISTANTS, ASSISTANT_MAP } from '../data/assistants';
import type { AssistantId, ChatSession } from '../types/assistant';
import { AssistantIcon } from './AssistantIcon';

interface HistoryViewProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  onOpenSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onClearAll: () => void;
  onStartNewChat: (assistantId: AssistantId) => void;
}

export function HistoryView({
  sessions,
  activeSessionId,
  onOpenSession,
  onDeleteSession,
  onClearAll,
  onStartNewChat,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [filterAssistant, setFilterAssistant] = useState<'all' | AssistantId>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = [...sessions]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .filter((s) => {
      if (filterAssistant !== 'all' && s.assistantId !== filterAssistant) return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.text.toLowerCase().includes(q))
      );
    });

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-24 lg:pb-12">
      <div className="flex items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">Message History</h1>
          <p className="text-xs text-slate-400 tabular-nums mt-0.5">
            {sessions.length} saved {sessions.length === 1 ? 'conversation' : 'conversations'} on this device
          </p>
        </div>

        {sessions.length > 0 && (
          <div>
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[40px] px-3 rounded-xl bg-rose-500 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#11161F] border border-white/10 text-xs text-slate-300 whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[40px] px-3 rounded-xl bg-[#11161F] border border-white/[0.08] hover:border-rose-500/40 text-xs font-medium text-slate-300 hover:text-rose-300 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Clear All
              </button>
            )}
          </div>
        )}
      </div>

      {/* Search */}
      <div className="relative mb-3">
        <Search
          className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search past messages or titles..."
          className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#11161F] border border-white/[0.08] focus:border-teal-500/50 text-sm text-white placeholder:text-slate-500 focus:outline-none"
        />
      </div>

      {/* Studio Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-3 mb-4 no-scrollbar">
        <button
          type="button"
          onClick={() => setFilterAssistant('all')}
          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            filterAssistant === 'all'
              ? 'bg-teal-500 text-slate-950 font-semibold'
              : 'bg-[#11161F] border border-white/[0.07] text-slate-300 hover:text-white'
          }`}
        >
          All Studios
        </button>
        {ASSISTANTS.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setFilterAssistant(a.id)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              filterAssistant === a.id
                ? 'bg-teal-500 text-slate-950 font-semibold'
                : 'bg-[#11161F] border border-white/[0.07] text-slate-300 hover:text-white'
            }`}
          >
            {a.shortName}
          </button>
        ))}
      </div>

      {/* Session List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#11161F] border border-white/[0.07] p-8 text-center">
          <MessageSquare className="w-8 h-8 text-slate-500 mx-auto mb-3" aria-hidden="true" />
          <p className="text-sm font-medium text-white mb-1">
            {sessions.length === 0 ? 'No saved chats yet' : 'No conversations match your filter'}
          </p>
          <p className="text-xs text-slate-400 mb-5">
            Start a new conversation with any assistant studio and it will appear here automatically.
          </p>
          <button
            type="button"
            onClick={() => onStartNewChat('ai-chat')}
            className="min-h-[44px] px-5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-sm font-semibold transition-colors"
          >
            Start AI Chat
          </button>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#11161F] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
          {filtered.map((session) => {
            const cfg = ASSISTANT_MAP[session.assistantId];
            const lastMsg = session.messages[session.messages.length - 1];
            const isActive = session.id === activeSessionId;
            return (
              <div
                key={session.id}
                className={`flex items-center justify-between gap-2 px-4 py-3 transition-colors ${
                  isActive ? 'bg-teal-500/[0.07]' : 'hover:bg-white/[0.02]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpenSession(session.id)}
                  className="flex-1 min-w-0 flex items-start gap-3 text-left min-h-[48px] py-1"
                >
                  <div
                    className={`w-9 h-9 rounded-xl ${cfg.accentBg} ${cfg.accentText} flex items-center justify-center shrink-0 mt-0.5`}
                  >
                    <AssistantIcon id={cfg.id} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white truncate">{session.title}</p>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      {cfg.name}
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">{session.messages.length} msgs</span>
                      <span aria-hidden="true"> · </span>
                      <span>{new Date(session.updatedAt).toLocaleDateString()}</span>
                    </p>
                    {lastMsg && (
                      <p className="text-xs text-slate-500 truncate mt-1">{lastMsg.text}</p>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteSession(session.id)}
                  aria-label={`Delete ${session.title}`}
                  className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
