import type { AssistantConfig, AssistantId } from '../types/assistant';

export const ASSISTANTS: AssistantConfig[] = [
  {
    id: 'ai-chat',
    name: 'AI Chat',
    shortName: 'Chat',
    category: 'General Intelligence',
    description:
      'Fast, context-aware reasoning for research, brainstorming, explanations, and everyday decisions.',
    placeholder: 'Ask ZL AI anything...',
    starterPrompts: [
      'Compare three sustainable side-business ideas I can launch from my phone',
      'Explain how edge caching reduces mobile web latency in plain language',
      'Help me prepare 5 sharp questions for a product manager interview',
    ],
    accentText: 'text-teal-400',
    accentBg: 'bg-teal-500/10',
    accentBorder: 'border-teal-500/25',
  },
  {
    id: 'coding',
    name: 'Coding Assistant',
    shortName: 'Code',
    category: 'Software Engineering',
    description:
      'Debug errors, write clean TypeScript, Python, or React modules, and review architecture.',
    placeholder: 'Describe a bug, paste code, or ask for an implementation...',
    starterPrompts: [
      'Write a reusable React hook for debounced search with AbortController',
      'Explain why my Express async route is hanging and show a safe error handler',
      'Build a rate-limited Python script to fetch paginated REST API data',
    ],
    accentText: 'text-sky-400',
    accentBg: 'bg-sky-500/10',
    accentBorder: 'border-sky-500/25',
  },
  {
    id: 'website-builder',
    name: 'Website Builder',
    shortName: 'Web',
    category: 'Frontend & Landing Pages',
    description:
      'Generate responsive HTML and Tailwind websites with a live interactive preview right inside chat.',
    placeholder: 'Describe the website or landing page you want to build...',
    starterPrompts: [
      'Build a mobile-first dark portfolio page for a freelance product photographer',
      'Create a clean SaaS pricing landing page with a monthly/annual toggle',
      'Design a minimalist coffee roastery storefront hero and menu grid',
    ],
    accentText: 'text-emerald-400',
    accentBg: 'bg-emerald-500/10',
    accentBorder: 'border-emerald-500/25',
  },
  {
    id: 'graphic-design',
    name: 'Graphic Design Assistant',
    shortName: 'Design',
    category: 'Brand & Visual Systems',
    description:
      'Craft color palettes, typography pairings, social layouts, and live-rendered custom SVG marks.',
    placeholder: 'Describe a logo, color palette, poster layout, or SVG graphic...',
    starterPrompts: [
      'Create a minimalist geometric SVG monogram logo for a fintech brand called Kova',
      'Propose a high-contrast dark color system and font pairing for a fitness app',
      'Design an Instagram carousel layout plan for a 5-slide product launch',
    ],
    accentText: 'text-amber-400',
    accentBg: 'bg-amber-500/10',
    accentBorder: 'border-amber-500/25',
  },
  {
    id: 'video-editing',
    name: 'Video Editing Assistant',
    shortName: 'Video',
    category: 'Production & Post',
    description:
      'Structure scene timelines, 3-second hooks, B-roll shot lists, captions, and pacing guides.',
    placeholder: 'Describe your video topic, length, and target platform...',
    starterPrompts: [
      'Create a 45-second Reels/Shorts editing timeline with hooks, cuts, and B-roll cues',
      'Write an engaging 5-minute YouTube tutorial script with pacing timestamps',
      'Suggest color grading LUT notes and sound design cues for a moody tech review',
    ],
    accentText: 'text-rose-400',
    accentBg: 'bg-rose-500/10',
    accentBorder: 'border-rose-500/25',
  },
  {
    id: 'writing-docs',
    name: 'Writing and Documents',
    shortName: 'Docs',
    category: 'Editorial & Business Prose',
    description:
      'Draft proposals, executive summaries, SOPs, emails, and polished reports ready to copy or export.',
    placeholder: 'Paste rough notes or describe the document you need...',
    starterPrompts: [
      'Turn rough bullet points into a concise client project proposal',
      'Rewrite a dense technical update into a clear 3-paragraph stakeholder email',
      'Draft a standard operating procedure for onboarding remote team members',
    ],
    accentText: 'text-indigo-400',
    accentBg: 'bg-indigo-500/10',
    accentBorder: 'border-indigo-500/25',
  },
  {
    id: 'telegram',
    name: 'Telegram Assistant',
    shortName: 'Telegram',
    category: 'Bots & Channel Workflows',
    description:
      'Write Telegram Bot API handlers, inline keyboard JSON, MarkdownV2 posts, and channel growth plans.',
    placeholder: 'Ask for Telegram bot code, channel post formatting, or automation...',
    starterPrompts: [
      'Format a crisp Telegram channel announcement with MarkdownV2 and inline buttons JSON',
      'Write a Node.js Telegram webhook bot that handles /start and /help commands',
      'Plan a 7-day automated content calendar for a tech news Telegram channel',
    ],
    accentText: 'text-cyan-400',
    accentBg: 'bg-cyan-500/10',
    accentBorder: 'border-cyan-500/25',
  },
  {
    id: 'task-planner',
    name: 'Task Planner',
    shortName: 'Tasks',
    category: 'Execution & Schedules',
    description:
      'Break ambitious goals into prioritized, checkable task lists with realistic time estimates.',
    placeholder: 'Share a goal, deadline, or messy to-do list to organize...',
    starterPrompts: [
      'Plan a 2-week sprint checklist to launch an Android web app MVP',
      'Organize my workday around 3 deep-work blocks and 4 urgent admin tasks',
      'Break down moving to a new apartment into a week-by-week interactive checklist',
    ],
    accentText: 'text-lime-400',
    accentBg: 'bg-lime-500/10',
    accentBorder: 'border-lime-500/25',
  },
  {
    id: 'file-helper',
    name: 'File Helper',
    shortName: 'Files',
    category: 'Document & Media Analysis',
    description:
      'Attach PDFs, images, CSVs, JSON, or code from your device to summarize, extract data, or convert.',
    placeholder: 'Attach a file below or paste file contents to analyze...',
    starterPrompts: [
      'Summarize the attached document into 5 key takeaways and action items',
      'Inspect this CSV or JSON snippet, spot anomalies, and format a clean summary',
      'Extract all text and structured details from an uploaded screenshot or PDF',
    ],
    accentText: 'text-orange-400',
    accentBg: 'bg-orange-500/10',
    accentBorder: 'border-orange-500/25',
  },
];

export const ASSISTANT_MAP: Record<AssistantId, AssistantConfig> = ASSISTANTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AssistantId, AssistantConfig>
);
