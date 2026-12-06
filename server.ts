import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, type Content, type Part } from '@google/genai';

import {
  ALLOWED_ASSISTANT_IDS,
  ALLOWED_BINARY_MIME_TYPES,
  ASSISTANT_SYSTEM_PROMPTS,
  getThinkingLevelForAssistant,
  type ServerAssistantId,
} from './server/assistantsPrompts.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODEL_NAME = 'gemini-3.5-flash-lite';
const IMAGE_MODEL_NAME = 'gemini-3.1-flash-lite-image';

const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 32000;
const MAX_IMAGE_PROMPT_CHARS = 4000;
const MAX_ATTACHMENTS_PER_MSG = 4;
const MAX_ATTACHMENT_BASE64_CHARS = 8 * 1024 * 1024;
const MAX_ATTACHMENT_TEXT_CHARS = 120000;

interface IncomingAttachment {
  name?: unknown;
  mimeType?: unknown;
  base64Data?: unknown;
  textContent?: unknown;
}

interface IncomingMessage {
  role?: unknown;
  text?: unknown;
  attachments?: unknown;
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    return null;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractReadableErrorMessage(raw: string): string {
  let current = raw.trim();

  for (let depth = 0; depth < 3; depth++) {
    if (!current.startsWith('{')) break;

    try {
      const parsed = JSON.parse(current) as {
        error?: { message?: string } | string;
        message?: string;
      };

      if (
        parsed &&
        typeof parsed.error === 'object' &&
        parsed.error?.message
      ) {
        current = parsed.error.message.trim();
      } else if (typeof parsed?.message === 'string') {
        current = parsed.message.trim();
      } else {
        break;
      }
    } catch {
      break;
    }
  }

  return current;
}

function isTransientUpstreamError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  return (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout')
  );
}

function formatGeminiError(
  err: unknown
): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const readable = extractReadableErrorMessage(raw);
  const lower = `${raw} ${readable}`.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return {
      status: 401,
      message:
        'Gemini API key is invalid or missing permissions. Check the server API key settings.',
    };
  }

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      message:
        'Gemini API quota reached. Please wait and try again.',
    };
  }

  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand')
  ) {
    return {
      status: 503,
      message:
        'Gemini is temporarily unavailable. Please try again.',
    };
  }

  if (
    lower.includes('not_found') ||
    lower.includes('404')
  ) {
    return {
      status: 404,
      message: `Requested Gemini model was not found or is unavailable (${readable || raw}).`,
    };
  }

  return {
    status: 500,
    message: readable || 'Unable to complete the Gemini request.',
  };
}

function buildContentParts(msg: IncomingMessage): Part[] {
  const parts: Part[] = [];

  if (Array.isArray(msg.attachments)) {
    const bounded = msg.attachments.slice(
      0,
      MAX_ATTACHMENTS_PER_MSG
    ) as IncomingAttachment[];

    for (const att of bounded) {
      if (!att || typeof att !== 'object') continue;

      const name =
        typeof att.name === 'string'
          ? att.name.slice(0, 180)
          : 'attachment';

      const mimeType =
        typeof att.mimeType === 'string'
          ? att.mimeType.trim()
          : '';

      if (
        typeof att.textContent === 'string' &&
        att.textContent.length > 0
      ) {
        const clippedText = att.textContent.slice(
          0,
          MAX_ATTACHMENT_TEXT_CHARS
        );

        parts.push({
          text: `[Attached file: ${name} (${mimeType || 'text/plain'})]\n\`\`\`\n${clippedText}\n\`\`\``,
        });
      } else if (
        typeof att.base64Data === 'string' &&
        att.base64Data.length > 0 &&
        att.base64Data.length <= MAX_ATTACHMENT_BASE64_CHARS &&
        ALLOWED_BINARY_MIME_TYPES.has(mimeType)
      ) {
        parts.push({
          inlineData: {
            mimeType,
            data: att.base64Data,
          },
        });

        parts.push({
          text: `[Attached binary file: ${name}]`,
        });
      }
    }
  }

  const text =
    typeof msg.text === 'string'
      ? msg.text.slice(0, MAX_MESSAGE_CHARS).trim()
      : '';

  if (text.length > 0) {
    parts.push({ text });
  } else if (parts.length > 0) {
    parts.push({
      text: 'Please analyze the attached file(s).',
    });
  }

  return parts;
}

async function startServer() {
  const app = express();

  app.disable('x-powered-by');

  app.use(
    express.json({
      limit: '16mb',
    })
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Referrer-Policy',
      'strict-origin-when-cross-origin'
    );

    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    const apiKeyConfigured = Boolean(
      process.env.GEMINI_API_KEY?.trim()
    );

    res.json({
      ok: true,
      apiKeyConfigured,
      model: MODEL_NAME,
      imageModel: IMAGE_MODEL_NAME,
    });
  });

  // AI Chat + Vision API
  app.post('/api/chat', async (req, res) => {
    const body = req.body as
      | {
          assistantId?: unknown;
          messages?: unknown;
        }
      | undefined;

    if (!body || typeof body !== 'object') {
      res.status(400).json({
        error: 'Invalid request payload.',
      });
      return;
    }

    const assistantIdRaw =
      typeof body.assistantId === 'string'
        ? body.assistantId
        : 'ai-chat';

    if (!ALLOWED_ASSISTANT_IDS.has(assistantIdRaw)) {
      res.status(400).json({
        error: 'Unsupported assistant mode requested.',
      });
      return;
    }

    const assistantId =
      assistantIdRaw as ServerAssistantId;

    if (
      !Array.isArray(body.messages) ||
      body.messages.length === 0
    ) {
      res.status(400).json({
        error: 'At least one chat message is required.',
      });
      return;
    }

    const ai = createGeminiClient();

    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const trimmedHistory = (
      body.messages as IncomingMessage[]
    ).slice(-MAX_MESSAGES);

    const contents: Content[] = [];

    for (const item of trimmedHistory) {
      if (!item || typeof item !== 'object') continue;

      const role =
        item.role === 'model'
          ? 'model'
          : item.role === 'user'
            ? 'user'
            : null;

      if (!role) continue;

      const parts = buildContentParts(item);

      if (parts.length > 0) {
        contents.push({
          role,
          parts,
        });
      }
    }

    if (contents.length === 0) {
      res.status(400).json({
        error: 'Message content cannot be empty.',
      });
      return;
    }

    // Server-Sent Events
    res.setHeader(
      'Content-Type',
      'text/event-stream; charset=utf-8'
    );

    res.setHeader(
      'Cache-Control',
      'no-cache, no-transform'
    );

    res.setHeader('Connection', 'keep-alive');

    res.flushHeaders?.();

    const sendEvent = (
      payload: Record<string, unknown>
    ) => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const maxAttempts = 3;

      let stream:
        | Awaited<
            ReturnType<typeof ai.models.generateContentStream>
          >
        | null = null;

      let lastError: unknown;

      for (
        let attempt = 1;
        attempt <= maxAttempts;
        attempt++
      ) {
        try {
          stream = await ai.models.generateContentStream({
            model: MODEL_NAME,
            contents,
            config: {
              systemInstruction:
                ASSISTANT_SYSTEM_PROMPTS[assistantId],

              thinkingConfig: {
                thinkingLevel:
                  getThinkingLevelForAssistant(assistantId),
              },
            },
          });

          break;
        } catch (err) {
          lastError = err;

          if (
            attempt < maxAttempts &&
            isTransientUpstreamError(err)
          ) {
            await new Promise((resolve) =>
              setTimeout(resolve, attempt * 1000)
            );

            continue;
          }

          throw err;
        }
      }

      if (!stream) {
        throw (
          lastError ??
          new Error('Unable to open Gemini stream.')
        );
      }

      for await (const chunk of stream) {
        if (res.destroyed) break;

        const text = chunk.text;

        if (text) {
          sendEvent({ text });
        }
      }

      if (!res.destroyed) {
        sendEvent({ done: true });
        res.end();
      }
    } catch (err) {
      if (!res.destroyed && !res.writableEnded) {
        const formatted = formatGeminiError(err);

        sendEvent({
          error: formatted.message,
          status: formatted.status,
        });

        res.end();
      }
    }
  });

  // Image Generation API
  app.post('/api/generate-image', async (req, res) => {
    const body = req.body as { prompt?: unknown } | undefined;

    if (!body || typeof body !== 'object') {
      res.status(400).json({
        error: 'Invalid request payload.',
      });
      return;
    }

    const prompt =
      typeof body.prompt === 'string'
        ? body.prompt.slice(0, MAX_IMAGE_PROMPT_CHARS).trim()
        : '';

    if (!prompt) {
      res.status(400).json({
        error: 'Image prompt is required.',
      });
      return;
    }

    const ai = createGeminiClient();

    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    try {
      const maxAttempts = 3;
      let response:
        | Awaited<ReturnType<typeof ai.models.generateContent>>
        | null = null;
      let lastError: unknown;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          response = await ai.models.generateContent({
            model: IMAGE_MODEL_NAME,
            contents: prompt,
            config: {
              responseModalities: ['TEXT', 'IMAGE'],
            },
          });
          break;
        } catch (err) {
          lastError = err;

          if (attempt < maxAttempts && isTransientUpstreamError(err)) {
            await new Promise((resolve) =>
              setTimeout(resolve, attempt * 1000)
            );
            continue;
          }

          throw err;
        }
      }

      if (!response) {
        throw lastError ?? new Error('Unable to generate image.');
      }

      let textMessage = '';
      let base64Image = '';
      let mimeType = 'image/png';

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (typeof part.text === 'string' && part.text.trim()) {
          textMessage += (textMessage ? '\n' : '') + part.text.trim();
        }
        if (part.inlineData?.data) {
          base64Image = part.inlineData.data;
          if (part.inlineData.mimeType) {
            mimeType = part.inlineData.mimeType;
          }
        }
      }

      if (!base64Image) {
        res.status(422).json({
          error:
            textMessage ||
            'No image was returned for this prompt. Try describing the image more clearly.',
        });
        return;
      }

      res.json({
        message: textMessage || 'ምስሉ ተፈጥሯል፦',
        imageUrl: `data:${mimeType};base64,${base64Image}`,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({
        error: formatted.message,
      });
    }
  });

  // Frontend hosting
  const isProd =
    process.env.NODE_ENV === 'production';

  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } =
      await import('vite');

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));

    // Express 4 and Express 5 compatible catch-all route
    app.get(/.*/, (_req, res) => {
      res.sendFile(
        path.join(distDir, 'index.html')
      );
    });
  }

  // Start server
  const port = Number(process.env.PORT) || 3000;

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `ZL AI server listening on port ${port}`
    );
  });
}

startServer().catch((err) => {
  console.error(
    'Failed to start ZL AI server:',
    err
  );

  process.exit(1);
});
