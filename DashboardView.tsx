import { useState, type FormEvent } from 'react';
import { ArrowRight, ArrowUp, Clock, Sparkles } from 'lucide-react';
import { ASSISTANTS, ASSISTANT_MAP } from '../data/assistants';
import type { AssistantId, ChatSession } from '../types/assistant';
import { AssistantIcon } from './AssistantIcon';

interface DashboardViewProps {
  sessions: ChatSession[];
  onSelectAssistant: (id: AssistantId) => void;
  onQuickStartPrompt: (assistantId: AssistantId, prompt: string) => void;
  onOpenSession: (sessionId: string) => void;
  onOpenGuide: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function DashboardView({
  sessions,
  onSelectAssistant,
  onQuickStartPrompt,
  onOpenSession,
  onOpenGuide,
}: DashboardViewProps) {
  const [quickAssistant, setQuickAssistant] = useState<AssistantId>('ai-chat');
  const [quickPrompt, setQuickPrompt] = useState('');

  const sessionCounts = sessions.reduce<Record<string, number>>((acc, s) => {
    acc[s.assistantId] = (acc[s.assistantId] || 0) + 1;
    return acc;
  }, {});

  const recentSessions = [...sessions]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 4);

  const handleQuickSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrompt.trim();
    if (!trimmed) {
      onSelectAssistant(quickAssistant);
      return;
    }
    onQuickStartPrompt(quickAssistant, trimmed);
    setQuickPrompt('');
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-12">
      {/* Editorial Hero Launcher */}
      <section className="mb-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-medium text-teal-400 tracking-wide mb-1.5">
              ZL AI Workspace · 9 Specialized Studios
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight text-balance">
              What are we building or solving today?
            </h1>
          </div>
          <button
            type="button"
            onClick={onOpenGuide}
            className="self-start md:self-auto inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#11161F] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white hover:border-teal-500/40 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4 text-teal-400" aria-hidden="true" />
            How to Test ZL AI
          </button>
        </div>

        {/* Universal Quick Prompt Bar */}
        <form
          onSubmit={handleQuickSubmit}
          className="rounded-2xl bg-[#11161F] border border-white/[0.09] focus-within:border-teal-500/50 transition-colors p-2.5 sm:p-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <label htmlFor="quick-assistant-select" className="sr-only">
              Choose Assistant Studio
            </label>
            <select
              id="quick-assistant-select"
              value={quickAssistant}
              onChange={(e) => setQuickAssistant(e.target.value as AssistantId)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0A0D12] border border-white/[0.08] text-sm font-medium text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 shrink-0"
            >
              {ASSISTANTS.map((assistant) => (
                <option key={assistant.id} value={assistant.id}>
                  {assistant.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2 flex-1 min-w-0">
              <input
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder={ASSISTANT_MAP[quickAssistant].placeholder}
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2 bg-transparent text-[15px] text-white placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Start chat"
                className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-teal-500 hover:bg-teal-400 active:scale-[0.98] text-slate-950 font-semibold text-sm inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0"
              >
                <span className="hidden sm:inline">Launch</span>
                <ArrowUp className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* 9 Specialized Assistant Studios Grid */}
      <section aria-labelledby="studios-heading" className="mb-10">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <h2 id="studios-heading" className="font-display text-lg font-semibold text-white">
            Assistant Studios
          </h2>
          <span className="text-xs text-slate-400 tabular-nums">9 active modules</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {ASSISTANTS.map((assistant) => {
            const count = sessionCounts[assistant.id] || 0;
            return (
              <button
                key={assistant.id}
                type="button"
                onClick={() => onSelectAssistant(assistant.id)}
                className="group text-left rounded-2xl bg-[#11161F] border border-white/[0.07] hover:border-teal-500/45 hover:bg-[#141B26] active:scale-[0.99] transition-all p-4 sm:p-5 flex flex-col justify-between min-h-[156px]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div
                      className={`w-10 h-10 rounded-xl ${assistant.accentBg} border ${assistant.accentBorder} ${assistant.accentText} flex items-center justify-center shrink-0`}
                    >
                      <AssistantIcon id={assistant.id} className="w-5 h-5" />
                    </div>
                    <ArrowRight
                      className="w-4 h-4 text-slate-500 group-hover:text-teal-400 group-hover:translate-x-0.5 transition-all shrink-0 mt-1"
                      aria-hidden="true"
                    />
                  </div>

                  <h3 className="font-display text-base font-semibold text-white mb-1">
                    {assistant.name}
                  </h3>
                  <p className="text-xs text-slate-400 mb-2">
                    {assistant.category}
                    {count > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums text-teal-400">
                          {count} {count === 1 ? 'chat' : 'chats'}
                        </span>
                      </>
                    )}
                  </p>
                  <p className="text-[13px] leading-relaxed text-slate-300 line-clamp-2">
                    {assistant.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Activity */}
      {recentSessions.length > 0 && (
        <section aria-labelledby="recent-heading">
          <div className="flex items-baseline justify-between gap-4 mb-3.5">
            <h2 id="recent-heading" className="font-display text-lg font-semibold text-white">
              Recent Conversations
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              {sessions.length} saved locally
            </span>
          </div>

          <div className="rounded-2xl bg-[#11161F] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
            {recentSessions.map((session) => {
              const cfg = ASSISTANT_MAP[session.assistantId];
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => onOpenSession(session.id)}
                  className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl ${cfg.accentBg} ${cfg.accentText} flex items-center justify-center shrink-0`}
                    >
                      <AssistantIcon id={cfg.id} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{session.title}</p>
                      <p className="text-xs text-slate-400 truncate">
                        {cfg.name}
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{session.messages.length} msgs</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-slate-500 shrink-0 tabular-nums">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{formatRelativeTime(session.updatedAt)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
