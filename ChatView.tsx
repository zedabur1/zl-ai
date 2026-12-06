import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Check,
  Copy,
  Download,
  File as FileIcon,
  Image as ImageIcon,
  Paperclip,
  Plus,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import { ASSISTANTS, ASSISTANT_MAP } from '../data/assistants';
import type { AssistantId, ChatMessage, ChatSession, FileAttachment } from '../types/assistant';
import { formatFileSize, readFileAsAttachment } from '../utils/storage';
import { AssistantIcon } from './AssistantIcon';
import { MessageRenderer } from './MessageRenderer';

interface ChatViewProps {
  session: ChatSession;
  isStreaming: boolean;
  errorMessage: string | null;
  onSendMessage: (text: string, attachments: FileAttachment[]) => void;
  onStopStreaming: () => void;
  onRetryLast: () => void;
  onSwitchAssistant: (assistantId: AssistantId) => void;
  onNewChat: () => void;
  onToggleTaskInMessage: (messageId: string, lineIdx: number) => void;
}

function formatMessageTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ChatView({
  session,
  isStreaming,
  errorMessage,
  onSendMessage,
  onStopStreaming,
  onRetryLast,
  onSwitchAssistant,
  onNewChat,
  onToggleTaskInMessage,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomAnchorRef = useRef<HTMLDivElement>(null);

  const assistant = ASSISTANT_MAP[session.assistantId];

  // Keep unsent attachments when switching chats.
  // Sent attachments are already saved inside their original messages.
  useEffect(() => {
    setInput('');
    setUploadError(null);
    setCopiedId(null);

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  }, [session.id]);

  // Keep the newest message visible.
  useEffect(() => {
    bottomAnchorRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end',
    });
  }, [session.messages.length, isStreaming]);

  // Automatically resize the message input.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;

    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 136)}px`;
  }, [input]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;

    if (!files || files.length === 0) return;

    setUploadError(null);

    const availableSlots = Math.max(0, 4 - attachments.length);
    const selectedFiles = Array.from(files).slice(0, availableSlots);
    const next: FileAttachment[] = [];

    for (const file of selectedFiles) {
      try {
        const parsed = await readFileAsAttachment(file);
        next.push(parsed);
      } catch (err) {
        setUploadError(
          err instanceof Error ? err.message : 'Unable to attach file.'
        );
      }
    }

    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next].slice(0, 4));
    }

    e.target.value = '';
  };

  const handleSubmit = () => {
    if (isStreaming) return;

    const trimmed = input.trim();

    if (!trimmed && attachments.length === 0) return;

    onSendMessage(trimmed, attachments);

    setInput('');
    setAttachments([]);
    setUploadError(null);

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);

      window.setTimeout(() => {
        setCopiedId((current) => (current === msg.id ? null : current));
      }, 1800);
    } catch {
      // Clipboard may be unavailable in some browsers.
    }
  };

  const handleExportMarkdown = () => {
    if (session.messages.length === 0) return;

    const lines = [
      `# ${session.title}`,
      `Studio: ${assistant.name}`,
      `Exported: ${new Date().toLocaleString()}`,
      '',
      ...session.messages.map(
        (m) =>
          `### ${m.role === 'user' ? 'You' : assistant.name} (${formatMessageTime(m.timestamp)})\n\n${m.text}\n`
      ),
    ];

    const blob = new Blob([lines.join('\n')], {
      type: 'text/markdown;charset=utf-8',
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = `${assistant.id}-${session.id.slice(0, 8)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full max-w-4xl mx-auto">
      {/* Contextual Studio Strip */}
      <div className="shrink-0 px-4 sm:px-6 py-2.5 border-b border-white/[0.07] bg-[#0A0D12]/90 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg ${assistant.accentBg} border ${assistant.accentBorder} ${assistant.accentText} flex items-center justify-center shrink-0`}
          >
            <AssistantIcon id={assistant.id} className="w-4 h-4" />
          </div>

          <div className="min-w-0">
            <label htmlFor="chat-studio-switcher" className="sr-only">
              Switch Assistant Studio
            </label>

            <select
              id="chat-studio-switcher"
              value={session.assistantId}
              onChange={(e) =>
                onSwitchAssistant(e.target.value as AssistantId)
              }
              className="bg-transparent text-sm font-display font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-md pr-2 truncate max-w-[190px] sm:max-w-xs"
            >
              {ASSISTANTS.map((a) => (
                <option
                  key={a.id}
                  value={a.id}
                  className="bg-[#11161F] text-white"
                >
                  {a.name}
                </option>
              ))}
            </select>

            <p className="text-[11px] text-slate-400 truncate hidden sm:block">
              {assistant.category}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {session.messages.length > 0 && (
            <button
              type="button"
              onClick={handleExportMarkdown}
              aria-label="Export conversation as Markdown"
              className="min-h-[40px] px-3 rounded-xl border border-white/[0.08] bg-[#11161F] hover:bg-white/[0.05] text-xs font-medium text-slate-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Export .md</span>
            </button>
          )}

          <button
            type="button"
            onClick={onNewChat}
            className="min-h-[40px] px-3 rounded-xl border border-white/[0.08] bg-[#11161F] hover:border-teal-500/40 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>
      </div>

      {/* Scrollable Message Thread */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
        {session.messages.length === 0 ? (
          <div className="py-6 sm:py-10 max-w-2xl mx-auto">
            <div className="flex items-center gap-3 mb-3">
              <div
                className={`w-12 h-12 rounded-2xl ${assistant.accentBg} border ${assistant.accentBorder} ${assistant.accentText} flex items-center justify-center shrink-0`}
              >
                <AssistantIcon id={assistant.id} className="w-6 h-6" />
              </div>

              <div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-white">
                  {assistant.name}
                </h2>
                <p className="text-xs text-slate-400">
                  {assistant.category}
                </p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-300 mb-6">
              {assistant.description}
            </p>

            {session.assistantId === 'file-helper' && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[76px] mb-5 rounded-2xl border border-dashed border-white/20 bg-[#11161F]/70 hover:border-teal-500/50 hover:bg-[#11161F] px-4 py-4 flex items-center justify-center gap-3 text-sm text-slate-300 transition-colors"
              >
                <Paperclip
                  className="w-5 h-5 text-teal-400 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Tap to upload a PDF, image, CSV, JSON, or code file from your device
                </span>
              </button>
            )}

            <div className="space-y-2.5">
              <p className="text-xs font-medium text-slate-400">
                Try a starter prompt
              </p>

              {assistant.starterPrompts.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSendMessage(prompt, [])}
                  className="w-full min-h-[48px] text-left px-4 py-3 rounded-xl bg-[#11161F] border border-white/[0.07] hover:border-teal-500/40 hover:bg-[#151C28] text-sm text-slate-200 transition-colors flex items-center justify-between gap-3"
                >
                  <span>{prompt}</span>
                  <ArrowUp
                    className="w-4 h-4 text-slate-500 rotate-45 shrink-0"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </div>
        ) : (
          session.messages.map((msg, index) => {
            const isUser = msg.role === 'user';
            const isLastModel =
              !isUser && index === session.messages.length - 1;

            if (isUser) {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-tr-sm bg-[#17202C] border border-white/[0.09] px-4 py-3 text-white">
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mb-2.5 flex flex-wrap gap-2">
                        {msg.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0F16] border border-white/[0.08] text-xs text-slate-200 max-w-full"
                          >
                            {att.mimeType.startsWith('image/') ? (
                              <ImageIcon
                                className="w-3.5 h-3.5 text-teal-400 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <FileIcon
                                className="w-3.5 h-3.5 text-teal-400 shrink-0"
                                aria-hidden="true"
                              />
                            )}

                            <span className="truncate max-w-[160px]">
                              {att.name}
                            </span>

                            <span className="text-slate-500 tabular-nums shrink-0">
                              {formatFileSize(att.size)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </p>

                    <div className="mt-1.5 text-right text-[11px] text-slate-400 tabular-nums">
                      {formatMessageTime(msg.timestamp)}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <article key={msg.id} className="flex items-start gap-3">
                <div
                  className={`w-8 h-8 rounded-xl ${assistant.accentBg} border ${assistant.accentBorder} ${assistant.accentText} flex items-center justify-center shrink-0 mt-0.5`}
                >
                  <AssistantIcon id={assistant.id} className="w-4 h-4" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5 text-xs text-slate-400">
                    <span className="font-medium text-slate-200">
                      {assistant.name}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {formatMessageTime(msg.timestamp)}
                    </span>
                  </div>

                  {msg.text ? (
                    <MessageRenderer
                      content={msg.text}
                      assistantId={session.assistantId}
                      onToggleTask={(lineIdx) =>
                        onToggleTaskInMessage(msg.id, lineIdx)
                      }
                    />
                  ) : isStreaming && isLastModel ? (
                    <div className="py-2 flex items-center gap-2 text-sm text-slate-400">
                      <span className="inline-block w-2 h-4 bg-teal-400 animate-pulse rounded-sm" />
                      <span>Thinking and streaming response...</span>
                    </div>
                  ) : null}

                  {msg.text && !(isStreaming && isLastModel) && (
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check
                              className="w-3.5 h-3.5 text-teal-400"
                              aria-hidden="true"
                            />
                            <span className="text-teal-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      {isLastModel && (
                        <button
                          type="button"
                          onClick={onRetryLast}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <RefreshCw
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                          <span>Regenerate</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-sm text-rose-200">
              <AlertCircle
                className="w-4 h-4 text-rose-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>

            <button
              type="button"
              onClick={onRetryLast}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-medium text-rose-100 whitespace-nowrap shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        <div ref={bottomAnchorRef} />
      </div>

      {/* Bottom Composer */}
      <div className="shrink-0 px-3 sm:px-6 pt-2 pb-safe bg-[#0A0D12] border-t border-white/[0.07]">
        {uploadError && (
          <div className="mb-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-2">
            <span>{uploadError}</span>

            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="Dismiss file error"
              className="p-1 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl bg-[#11161F] border border-white/[0.09] text-xs text-slate-200"
              >
                {att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="w-6 h-6 rounded object-cover shrink-0"
                  />
                ) : (
                  <FileIcon
                    className="w-4 h-4 text-teal-400 shrink-0"
                    aria-hidden="true"
                  />
                )}

                <span className="truncate max-w-[130px]">
                  {att.name}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) =>
                      prev.filter((item) => item.id !== att.id)
                    )
                  }
                  aria-label={`Remove ${att.name}`}
                  className="w-6 h-6 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 rounded-2xl bg-[#11161F] border border-white/[0.09] focus-within:border-teal-500/50 p-1.5 sm:p-2 transition-colors">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.sql,.log"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isStreaming || attachments.length >= 4}
            aria-label="Attach file"
            title="Attach image, PDF, CSV, JSON, or code"
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 flex items-center justify-center transition-colors shrink-0"
          >
            <Paperclip className="w-5 h-5" aria-hidden="true" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={assistant.placeholder}
            className="flex-1 min-w-0 max-h-[136px] py-2.5 px-1 bg-transparent text-[15px] text-white placeholder:text-slate-500 focus:outline-none resize-none leading-snug"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStopStreaming}
              aria-label="Stop response"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30 flex items-center justify-center transition-colors shrink-0"
            >
              <Square
                className="w-4 h-4 fill-current"
                aria-hidden="true"
              />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!input.trim() && attachments.length === 0}
              aria-label="Send message"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-teal-500 hover:bg-teal-400 disabled:bg-white/[0.06] disabled:text-slate-500 text-slate-950 flex items-center justify-center transition-colors shrink-0"
            >
              <ArrowUp
                className="w-5 h-5 stroke-[2.25]"
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
