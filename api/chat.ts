export const config = {
  runtime: 'edge',
};

const SYSTEM_PROMPTS: Record<string, string> = {
  'ai-chat': 'You are ZL AI, a helpful, clear, and friendly assistant. Reply in the same language the user uses (Amharic or English).',
  coder: 'You are ZL AI Code Studio. Give clean, practical code examples, clear explanations, and step-by-step debugging help.',
  designer: 'You are ZL AI Design & Brand assistant. Give creative, structured ideas for UI, branding, colors, and layouts.',
  writer: 'You are ZL AI Writing Studio. Help draft essays, scripts, lyrics, and clear stories with strong structure.',
};

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: 'GEMINI_API_KEY is not set in Vercel Environment Variables.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  try {
    const body = (await req.json()) as {
      assistantId?: string;
      messages?: { role: 'user' | 'model'; text: string }[];
    };

    const assistantId = body.assistantId ?? 'ai-chat';
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];

    const contents = rawMessages
      .filter((m) => typeof m.text === 'string' && m.text.trim().length > 0)
      .map((m) => ({
        role: m.role === 'model' ? 'model' : 'user',
        parts: [{ text: m.text }],
      }));

    if (contents.length === 0) {
      return new Response(JSON.stringify({ error: 'No message text provided.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const geminiUrl =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse';

    const geminiRes = await fetch(geminiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_PROMPTS[assistantId] ?? SYSTEM_PROMPTS['ai-chat'] }],
        },
        contents,
      }),
    });

    if (!geminiRes.ok || !geminiRes.body) {
      const errText = await geminiRes.text().catch(() => 'Gemini API error');
      return new Response(JSON.stringify({ error: errText }), {
        status: geminiRes.status || 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const stream = new ReadableStream({
      async start(controller) {
        const reader = geminiRes.body!.getReader();
        let buffer = '';

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              const jsonPart = trimmed.slice(5).trim();
              if (!jsonPart || jsonPart === '[DONE]') continue;

              try {
                const parsed = JSON.parse(jsonPart) as {
                  candidates?: {
                    content?: { parts?: { text?: string }[] };
                  }[];
                };
                const chunkText =
                  parsed.candidates?.[0]?.content?.parts
                    ?.map((p) => p.text ?? '')
                    .join('') ?? '';

                if (chunkText) {
                  controller.enqueue(
                    encoder.encode(`data: ${JSON.stringify({ text: chunkText })}\n\n`)
                  );
                }
              } catch {
                // ignore partial/non-JSON SSE lines
              }
            }
          }

          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
          controller.close();
        } catch (streamErr) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                error: streamErr instanceof Error ? streamErr.message : 'Stream failed',
              })}\n\n`
            )
          );
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
