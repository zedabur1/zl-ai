export type AssistantId =
  | 'ai-chat'
  | 'coding'
  | 'website-builder'
  | 'graphic-design'
  | 'video-editing'
  | 'writing-docs'
  | 'telegram'
  | 'task-planner'
  | 'file-helper';

export type MobileTab = 'dashboard' | 'chat' | 'history' | 'guide';

export interface FileAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  base64Data?: string;
  textContent?: string;
  previewUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
  attachments?: FileAttachment[];
  error?: boolean;
}

export interface ChatSession {
  id: string;
  assistantId: AssistantId;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
  createdAt: number;
}

export interface AssistantConfig {
  id: AssistantId;
  name: string;
  shortName: string;
  category: string;
  description: string;
  placeholder: string;
  starterPrompts: string[];
  accentText: string;
  accentBg: string;
  accentBorder: string;
}
