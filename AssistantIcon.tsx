import {
  Code2,
  FileText,
  Film,
  FolderSearch,
  Globe,
  ListChecks,
  MessageSquare,
  Palette,
  Send,
} from 'lucide-react';
import type { AssistantId } from '../types/assistant';

interface AssistantIconProps {
  id: AssistantId;
  className?: string;
}

export function AssistantIcon({ id, className = 'w-5 h-5' }: AssistantIconProps) {
  switch (id) {
    case 'ai-chat':
      return <MessageSquare className={className} aria-hidden="true" />;
    case 'coding':
      return <Code2 className={className} aria-hidden="true" />;
    case 'website-builder':
      return <Globe className={className} aria-hidden="true" />;
    case 'graphic-design':
      return <Palette className={className} aria-hidden="true" />;
    case 'video-editing':
      return <Film className={className} aria-hidden="true" />;
    case 'writing-docs':
      return <FileText className={className} aria-hidden="true" />;
    case 'telegram':
      return <Send className={className} aria-hidden="true" />;
    case 'task-planner':
      return <ListChecks className={className} aria-hidden="true" />;
    case 'file-helper':
      return <FolderSearch className={className} aria-hidden="true" />;
  }
}
