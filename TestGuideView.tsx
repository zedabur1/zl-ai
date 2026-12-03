import { useEffect, useState } from 'react';
import { Check, Play, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import type { AssistantId } from '../types/assistant';
import { loadTestChecklist, saveTestChecklist } from '../utils/storage';

interface TestGuideViewProps {
  onLaunchSampleTest: (assistantId: AssistantId, prompt: string) => void;
}

interface HealthState {
  loading: boolean;
  ok: boolean;
  apiKeyConfigured: boolean;
  model?: string;
  error?: string;
}

interface TestCase {
  id: string;
  title: string;
  studio: AssistantId;
  studioLabel: string;
  instruction: string;
  samplePrompt?: string;
}

const TEST_CASES: TestCase[] = [
  {
    id: 'streaming-chat',
    title: 'Verify live streaming AI response',
    studio: 'ai-chat',
    studioLabel: 'AI Chat',
    instruction: 'Send a prompt and confirm text streams smoothly token-by-token from the server.',
    samplePrompt: 'Give me 3 concise tips for designing battery-friendly Android web apps.',
  },
  {
    id: 'coding-blocks',
    title: 'Test syntax code blocks & 1-tap copy',
    studio: 'coding',
    studioLabel: 'Coding Assistant',
    instruction: 'Verify code blocks display with language headers and Copy button feedback.',
    samplePrompt: 'Write a clean TypeScript Express middleware for request timeout handling.',
  },
  {
    id: 'website-preview',
    title: 'Verify live Website Builder preview',
    studio: 'website-builder',
    studioLabel: 'Website Builder',
    instruction: 'Confirm HTML output renders inside the Mobile / Full live preview iframe.',
    samplePrompt: 'Build a dark responsive landing page hero for a mobile weather app called Nimbus.',
  },
  {
    id: 'svg-preview',
    title: 'Verify live SVG graphic rendering',
    studio: 'graphic-design',
    studioLabel: 'Graphic Design Assistant',
    instruction: 'Check that SVG output switches cleanly between Preview and SVG Code.',
    samplePrompt: 'Design a minimal geometric SVG logo mark for ZL AI using dark slate and teal.',
  },
  {
    id: 'interactive-tasks',
    title: 'Check off interactive Task Planner items',
    studio: 'task-planner',
    studioLabel: 'Task Planner',
    instruction: 'Tap generated task checkboxes and confirm checked state persists across reloads.',
    samplePrompt: 'Create a 5-step launch checklist for testing a mobile web app on Android.',
  },
  {
    id: 'file-helper',
    title: 'Attach and analyze a file from your device',
    studio: 'file-helper',
    studioLabel: 'File Helper',
    instruction: 'Use the paperclip button to upload a TXT, CSV, JSON, PDF, or screenshot image.',
  },
  {
    id: 'history-persistence',
    title: 'Verify chat history persistence',
    studio: 'ai-chat',
    studioLabel: 'History Tab',
    instruction: 'Reload the browser tab and confirm past conversations remain accessible in History.',
  },
];

export function TestGuideView({ onLaunchSampleTest }: TestGuideViewProps) {
  const [checklist, setChecklist] = useState<Record<string, boolean>>(() => loadTestChecklist());
  const [health, setHealth] = useState<HealthState>({
    loading: true,
    ok: false,
    apiKeyConfigured: false,
  });

  const checkHealth = async () => {
    setHealth((prev) => ({ ...prev, loading: true, error: undefined }));
    try {
      const res = await fetch('/api/health');
      const data = (await res.json()) as { ok?: boolean; apiKeyConfigured?: boolean; model?: string };
      setHealth({
        loading: false,
        ok: Boolean(res.ok && data.ok),
        apiKeyConfigured: Boolean(data.apiKeyConfigured),
        model: data.model,
      });
    } catch {
      setHealth({
        loading: false,
        ok: false,
        apiKeyConfigured: false,
        error: 'Could not reach the backend server.',
      });
    }
  };

  useEffect(() => {
    void checkHealth();
  }, []);

  const toggleItem = (id: string) => {
    setChecklist((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      saveTestChecklist(next);
      return next;
    });
  };

  const completedCount = TEST_CASES.filter((t) => checklist[t.id]).length;

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-24 lg:pb-12">
      <div className="mb-6">
        <p className="text-xs font-medium text-teal-400 mb-1">QA & Verification Guide</p>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
          How to Test ZL AI
        </h1>
        <p className="text-sm text-slate-300 mt-1.5 max-w-2xl leading-relaxed">
          Verify server-side Gemini connectivity, Android mobile ergonomics, and every assistant studio using the live checks below.
        </p>
      </div>

      {/* Live Server Health Check */}
      <section className="rounded-2xl bg-[#11161F] border border-white/[0.08] p-4 sm:p-5 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/10 border border-teal-500/25 text-teal-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Server-Side Gemini Connection
              </h2>
              {health.loading ? (
                <p className="text-xs text-slate-400 mt-0.5">Checking backend endpoint...</p>
              ) : health.error ? (
                <p className="text-xs text-rose-300 mt-0.5">{health.error}</p>
              ) : (
                <p className="text-xs text-slate-300 mt-0.5">
                  Backend: {health.ok ? 'Reachable' : 'Unavailable'}
                  <span aria-hidden="true"> · </span>
                  API Key:{' '}
                  <span className={health.apiKeyConfigured ? 'text-teal-400 font-medium' : 'text-amber-300 font-medium'}>
                    {health.apiKeyConfigured ? 'Configured on server' : 'Not set in environment'}
                  </span>
                  {health.model && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono text-slate-400">{health.model}</span>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={checkHealth}
            className="min-h-[44px] px-4 rounded-xl bg-[#0A0D12] border border-white/[0.08] hover:border-teal-500/40 text-xs font-medium text-slate-200 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${health.loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Re-check Server
          </button>
        </div>

        {!health.loading && !health.apiKeyConfigured && (
          <div className="mt-4 pt-3.5 border-t border-white/[0.07] text-xs text-amber-200/90 leading-relaxed">
            To enable live AI responses, configure your server Gemini API key in AI Studio{' '}
            <strong className="font-semibold text-white">Settings &gt; Secrets</strong> (or your local server <code className="font-mono">.env</code> file) and restart the server. Keys remain strictly on the server.
          </div>
        )}
      </section>

      {/* Interactive Feature Test Suite */}
      <section className="mb-6">
        <div className="flex items-baseline justify-between gap-4 mb-3">
          <h2 className="font-display text-lg font-semibold text-white">Interactive Test Checklist</h2>
          <span className="text-xs text-slate-400 tabular-nums">
            {completedCount} / {TEST_CASES.length} verified
          </span>
        </div>

        <div className="rounded-2xl bg-[#11161F] border border-white/[0.08] divide-y divide-white/[0.06] overflow-hidden">
          {TEST_CASES.map((tc) => {
            const done = Boolean(checklist[tc.id]);
            return (
              <div
                key={tc.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => toggleItem(tc.id)}
                  className="flex items-start gap-3 text-left flex-1 min-w-0 min-h-[44px]"
                >
                  <span
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      done
                        ? 'bg-teal-500 border-teal-500 text-slate-950'
                        : 'border-slate-600 bg-transparent'
                    }`}
                  >
                    {done && <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0">
                    <p className={`text-sm font-medium ${done ? 'line-through text-slate-500' : 'text-white'}`}>
                      {tc.title}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {tc.studioLabel}
                      <span aria-hidden="true"> · </span>
                      <span>{tc.instruction}</span>
                    </p>
                  </div>
                </button>

                {tc.samplePrompt && (
                  <button
                    type="button"
                    onClick={() => onLaunchSampleTest(tc.studio, tc.samplePrompt!)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/[0.09] hover:border-teal-500/45 text-xs font-medium text-teal-300 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    Run Sample
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Android & Local Testing Tips */}
      <section className="rounded-2xl bg-[#11161F] border border-white/[0.08] p-4 sm:p-5">
        <div className="flex items-center gap-2.5 mb-3">
          <Smartphone className="w-5 h-5 text-teal-400 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-white">
            Android Phone Testing Steps
          </h2>
        </div>
        <ol className="space-y-2 text-sm text-slate-300 list-decimal pl-5 leading-relaxed">
          <li>
            Open the app URL directly on Android Chrome or toggle Chrome DevTools Device Toolbar to{' '}
            <span className="font-mono text-xs text-slate-200">360×800</span> or{' '}
            <span className="font-mono text-xs text-slate-200">412×915</span>.
          </li>
          <li>
            Confirm single-thumb navigation via the bottom tab bar and verify the chat composer stays above the Android on-screen keyboard when typing.
          </li>
          <li>
            In <strong className="text-white">File Helper</strong>, tap the paperclip icon to pick a photo, PDF, or text file from Android storage and verify Gemini summarizes it.
          </li>
          <li>
            Check browser DevTools Network tab on <code className="font-mono text-xs text-teal-300">POST /api/chat</code> to verify no Gemini API key ever appears in frontend bundles or client requests.
          </li>
        </ol>
      </section>
    </div>
  );
}
