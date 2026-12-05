
import { useState, type ReactNode } from 'react';
import { Check, Code2, Copy, Eye, Monitor, Smartphone } from 'lucide-react';
import type { AssistantId } from '../types/assistant';

interface MessageRendererProps {
  content: string;
  assistantId: AssistantId;
  onToggleTask?: (lineIndex: number) => void;
}

const SAFE_SVG_TAGS = new Set([
  'svg', 'g', 'path', 'rect', 'circle', 'ellipse',
  'line', 'polyline', 'polygon', 'text', 'tspan',
  'defs', 'linearGradient', 'radialGradient', 'stop',
  'clipPath', 'mask', 'title', 'desc',
]);

const SAFE_SVG_ATTRIBUTES = new Set([
  'xmlns', 'xmlns:xlink', 'viewBox', 'width', 'height',
  'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points',
  'fill', 'fill-rule', 'fill-opacity',
  'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-opacity',
  'opacity', 'transform', 'preserveAspectRatio',
  'offset', 'stop-color', 'stop-opacity',
  'gradientUnits', 'gradientTransform',
  'spreadMethod', 'clipPathUnits',
  'maskUnits', 'maskContentUnits',
  'id', 'font-family', 'font-size',
  'font-weight', 'text-anchor',
  'dominant-baseline', 'letter-spacing',
  'href', 'xlink:href',
]);

function sanitizeSvgForDataUrl(svgRaw: string): string {
  const safeFallback =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"></svg>';

  try {
    if (!svgRaw || svgRaw.length > 500000) {
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeFallback)}`;
    }

    const parser = new DOMParser();
    const document = parser.parseFromString(svgRaw, 'image/svg+xml');

    if (
      document.querySelector('parsererror') ||
      document.doctype ||
      document.documentElement.localName !== 'svg'
    ) {
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeFallback)}`;
    }

    const root = document.documentElement;

    const cleanNode = (node: Element) => {
      for (const child of Array.from(node.children)) {
        if (!SAFE_SVG_TAGS.has(child.localName)) {
          child.remove();
          continue;
        }
        cleanNode(child);
      }

      for (const attribute of Array.from(node.attributes)) {
        const name = attribute.name;
        const value = attribute.value.trim();

        if (!SAFE_SVG_ATTRIBUTES.has(name)) {
          node.removeAttribute(name);
          continue;
        }

        if (
          name === 'href' ||
          name === 'xlink:href'
        ) {
          if (!value.startsWith('#')) {
            node.removeAttribute(name);
          }
          continue;
        }

        if (/url\s*\(/i.test(value) && !/^url\(\s*#[\w-]+\s*\)$/i.test(value)) {
          node.removeAttribute(name);
        }
      }
    };

    cleanNode(root);

    const cleaned = new XMLSerializer().serializeToString(root);

    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleaned)}`;
  } catch {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeFallback)}`;
  }
}

function renderInlineFormatting(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];

    if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={`ic-${keyCounter++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-white/[0.08] border border-white/[0.08] font-mono text-[13px] text-teal-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={`b-${keyCounter++}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={`i-${keyCounter++}`} className="italic text-slate-200">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);

      if (linkMatch) {
        tokens.push(
          <a
            key={`a-${keyCounter++}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            className="text-teal-400 underline underline-offset-4 hover:text-teal-300 break-all"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        tokens.push(token);
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

interface CodeBlockCardProps {
  language: string;
  code: string;
  assistantId: AssistantId;
}

function CodeBlockCard({ language, code, assistantId }: CodeBlockCardProps) {
  const [copied, setCopied] = useState(false);
  const normalizedLang = language.toLowerCase().trim();

  const isHtmlPreviewable =
    (normalizedLang === 'html' || normalizedLang === 'htm') &&
    (
      assistantId === 'website-builder' ||
      code.includes('<html') ||
      code.includes('<div') ||
      code.includes('<section')
    );

  const isSvgPreviewable =
    (normalizedLang === 'svg' ||
      (normalizedLang === 'xml' && code.includes('<svg'))) &&
    code.includes('<svg');

  const [tab, setTab] = useState<'code' | 'preview'>(
    isHtmlPreviewable || isSvgPreviewable ? 'preview' : 'code'
  );

  const [previewDevice, setPreviewDevice] =
    useState<'mobile' | 'desktop'>('mobile');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard access may be unavailable.
    }
  };

  return (
    <div className="my-3 rounded-xl border border-white/[0.09] bg-[#0B0F16] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/[0.07] bg-[#111722]">
        <span className="font-mono text-xs text-slate-400 truncate">
          {language || 'code'}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {(isHtmlPreviewable || isSvgPreviewable) && (
            <div className="flex items-center bg-[#0A0D12] rounded-lg p-0.5 border border-white/[0.07]">
              <button
                type="button"
                onClick={() => setTab('preview')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'preview'
                    ? 'bg-teal-500/20 text-teal-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                Preview
              </button>

              <button
                type="button"
                onClick={() => setTab('code')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'code'
                    ? 'bg-teal-500/20 text-teal-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                Code
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
                <span className="text-teal-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {tab === 'preview' && isHtmlPreviewable ? (
        <div className="bg-[#07090D] p-3">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs text-slate-400">
              Sandboxed Live Preview
            </span>

            <div className="flex items-center gap-1 bg-[#11161F] p-0.5 rounded-lg border border-white/[0.07]">
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                aria-label="Mobile preview width"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 ${
                  previewDevice === 'mobile'
                    ? 'bg-white/10 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                Mobile
              </button>

              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                aria-label="Desktop preview width"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 ${
                  previewDevice === 'desktop'
                    ? 'bg-white/10 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                Full
              </button>
            </div>
          </div>

          <div className="flex justify-center overflow-x-auto">
            <iframe
              title="Website Builder Live Preview"
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              loading="lazy"
              srcDoc={code}
              className={`bg-white rounded-lg border border-white/10 transition-all h-[380px] ${
                previewDevice === 'mobile'
                  ? 'w-full max-w-[375px]'
                  : 'w-full'
              }`}
            />
          </div>
        </div>
      ) : tab === 'preview' && isSvgPreviewable ? (
        <div className="p-6 flex items-center justify-center bg-[#121824]">
          <img
            src={sanitizeSvgForDataUrl(code)}
            alt="Generated SVG graphic preview"
            className="max-w-full max-h-64 object-contain"
          />
        </div>
      ) : (
        <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono text-slate-200">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

export function MessageRenderer({
  content,
  assistantId,
  onToggleTask
}: MessageRendererProps) {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];

  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trimStart().startsWith('```')) {
      const lang = line.trimStart().slice(3).trim();
      const codeLines: string[] = [];

      i++;

      while (
        i < lines.length &&
        !lines[i].trimStart().startsWith('```')
      ) {
        codeLines.push(lines[i]);
        i++;
      }

      if (i < lines.length) i++;

      blocks.push(
        <CodeBlockCard
          key={`code-${blockKey++}`}
          language={lang}
          code={codeLines.join('\n')}
          assistantId={assistantId}
        />
      );

      continue;
    }

    // Markdown table
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      lines[i + 1].includes('---')
    ) {
      const tableLines: string[] = [];

      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i]);
        i++;
      }

      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());

      const headers = parseRow(tableLines[0] || '');
      const bodyRows = tableLines.slice(2).map(parseRow);

      blocks.push(
        <div
          key={`tbl-${blockKey++}`}
          className="my-3 overflow-x-auto rounded-xl border border-white/[0.08]"
        >
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#121822] border-b border-white/[0.08]">
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="px-3 py-2.5 font-semibold text-slate-200 whitespace-nowrap"
                  >
                    {renderInlineFormatting(h)}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-white/[0.06]">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-white/[0.02]">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3 py-2 text-slate-300 align-top"
                    >
                      {renderInlineFormatting(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

      continue;
    }

    // Headings
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);

    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];

      if (level === 1) {
        blocks.push(
          <h2
            key={`h1-${blockKey++}`}
            className="font-display text-lg font-semibold text-white mt-4 mb-2"
          >
            {renderInlineFormatting(headingText)}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={`h2-${blockKey++}`}
            className="font-display text-base font-semibold text-white mt-3.5 mb-1.5"
          >
            {renderInlineFormatting(headingText)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={`h3-${blockKey++}`}
            className="text-sm font-semibold text-teal-300 mt-3 mb-1"
          >
            {renderInlineFormatting(headingText)}
          </h4>
        );
      }

      i++;
      continue;
    }

    // Interactive task checkboxes
    const taskMatch = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(line.trim());

    if (taskMatch) {
      const taskGroup: Array<{
        lineIdx: number;
        checked: boolean;
        text: string;
      }> = [];

      while (i < lines.length) {
        const m = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(lines[i].trim());

        if (!m) break;

        taskGroup.push({
          lineIdx: i,
          checked: m[1].toLowerCase() === 'x',
          text: m[2],
        });

        i++;
      }

      blocks.push(
        <div
          key={`tasks-${blockKey++}`}
          className="my-2.5 divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#10151E]"
        >
          {taskGroup.map((task) => (
            <button
              key={task.lineIdx}
              type="button"
              disabled={!onToggleTask}
              onClick={() => onToggleTask?.(task.lineIdx)}
              className="w-full min-h-[44px] px-3.5 py-2.5 flex items-start gap-3 text-left hover:bg-white/[0.03] transition-colors disabled:cursor-default"
            >
              <span
                className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  task.checked
                    ? 'bg-teal-500 border-teal-500 text-slate-950'
                    : 'border-slate-600 bg-transparent'
                }`}
              >
                {task.checked && (
                  <Check
                    className="w-3.5 h-3.5 stroke-[2.5]"
                    aria-hidden="true"
                  />
                )}
              </span>

              <span
                className={`text-[15px] leading-relaxed ${
                  task.checked
                    ? 'line-through text-slate-500'
                    : 'text-slate-200'
                }`}
              >
                {renderInlineFormatting(task.text)}
              </span>
            </button>
          ))}
        </div>
      );

      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(line.trim())) {
      const items: string[] = [];

      while (
        i < lines.length &&
        /^[-*]\s+/.test(lines[i].trim()) &&
        !/^[-*]\s+\[[ xX]\]/.test(lines[i].trim())
      ) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }

      blocks.push(
        <ul
          key={`ul-${blockKey++}`}
          className="my-2 space-y-1.5 pl-4 list-disc marker:text-teal-400"
        >
          {items.map((item, idx) => (
            <li
              key={idx}
              className="text-[15px] leading-relaxed text-slate-200"
            >
              {renderInlineFormatting(item)}
            </li>
          ))}
        </ul>
      );

      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line.trim())) {
      const items: string[] = [];

      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }

      blocks.push(
        <ol
          key={`ol-${blockKey++}`}
          className="my-2 space-y-1.5 pl-5 list-decimal marker:text-teal-400 marker:font-mono marker:text-xs"
        >
          {items.map((item, idx) => (
            <li
              key={idx}
              className="text-[15px] leading-relaxed text-slate-200"
            >
              {renderInlineFormatting(item)}
            </li>
          ))}
        </ol>
      );

      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(line.trim())) {
      blocks.push(
        <hr
          key={`hr-${blockKey++}`}
          className="my-3 border-white/[0.08]"
        />
      );

      i++;
      continue;
    }

    // Empty line
    if (line.trim() === '') {
      i++;
      continue;
    }

    // Standard paragraph
    const paraLines: string[] = [];

    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trimStart().startsWith('```') &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !(
        lines[i].trim().startsWith('|') &&
        i + 1 < lines.length &&
        lines[i + 1].includes('---')
      )
    ) {
      paraLines.push(lines[i]);
      i++;
    }

    blocks.push(
      <p
        key={`p-${blockKey++}`}
        className="text-[15px] leading-[1.65] text-slate-200 my-2 first:mt-0 last:mb-0"
      >
        {renderInlineFormatting(paraLines.join(' '))}
      </p>
    );
  }

  return <div className="min-w-0 break-words">{blocks}</div>;
}
