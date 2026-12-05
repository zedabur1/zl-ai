
import type { ChatSession, FileAttachment } from '../types/assistant';

const SESSIONS_KEY = 'zl_ai_sessions_v1';
const ACTIVE_SESSION_KEY = 'zl_ai_active_session_v1';
const TEST_CHECKLIST_KEY = 'zl_ai_test_checklist_v1';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'json', 'js', 'jsx',
  'ts', 'tsx', 'py', 'html', 'htm', 'css', 'scss',
  'xml', 'yaml', 'yml', 'sql', 'sh', 'env', 'log',
]);

const BINARY_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

export function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed as ChatSession[];
  } catch {
    return [];
  }
}

export function saveSessions(sessions: ChatSession[]): void {
  try {
    // Save lightweight attachment metadata only.
    // Do not save Base64 data or data URLs in localStorage.
    const compact = sessions.slice(0, 60).map((session) => ({
      ...session,
      messages: session.messages.map((msg) => ({
        ...msg,
        attachments: msg.attachments?.map((att) => ({
          id: att.id,
          name: att.name,
          mimeType: att.mimeType,
          size: att.size,
          textContent: att.textContent
            ? att.textContent.slice(0, 4000)
            : undefined,
        })),
      })),
    }));

    localStorage.setItem(SESSIONS_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

export function loadActiveSessionId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveActiveSessionId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_SESSION_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}

export function loadTestChecklist(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(TEST_CHECKLIST_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw);

    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, boolean>)
      : {};
  } catch {
    return {};
  }
}

export function saveTestChecklist(state: Record<string, boolean>): void {
  try {
    localStorage.setItem(TEST_CHECKLIST_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors.
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function readFileAsAttachment(
  file: File
): Promise<FileAttachment> {
  const maxBytes = 6 * 1024 * 1024;

  if (file.size > maxBytes) {
    throw new Error(`"${file.name}" exceeds the 6 MB upload limit.`);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || '';

  const isTextLike =
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    file.type === 'application/javascript' ||
    TEXT_EXTENSIONS.has(ext);

  if (isTextLike) {
    const textContent = await file.text();

    return {
      id: crypto.randomUUID(),
      name: file.name,
      mimeType: file.type || 'text/plain',
      size: file.size,
      textContent: textContent.slice(0, 120000),
    };
  }

  const normalizedMime =
    file.type || (ext === 'pdf' ? 'application/pdf' : '');

  if (!BINARY_MIME_TYPES.has(normalizedMime)) {
    throw new Error(
      `Unsupported file type for "${file.name}". Supported: PNG, JPG, WEBP, GIF, PDF, TXT, MD, CSV, JSON, and code files.`
    );
  }

  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result =
        typeof reader.result === 'string' ? reader.result : '';

      const commaIdx = result.indexOf(',');

      resolve(
        commaIdx >= 0 ? result.slice(commaIdx + 1) : result
      );
    };

    reader.onerror = () => {
      reject(new Error(`Failed to read "${file.name}".`));
    };

    reader.readAsDataURL(file);
  });

  const previewUrl = normalizedMime.startsWith('image/')
    ? `data:${normalizedMime};base64,${base64Data}`
    : undefined;

  return {
    id: crypto.randomUUID(),
    name: file.name,
    mimeType: normalizedMime,
    size: file.size,
    base64Data,
    previewUrl,
  };
}
