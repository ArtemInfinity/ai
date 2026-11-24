import {
  streamText,
  convertToModelMessages,
  toUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
  type ModelMessage,
} from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { z } from 'zod';
import { db } from '@/db';
import { chatsTable, messagesTable } from '@/db/schema';
import { eq, asc, desc } from 'drizzle-orm';

const aiProvider = createOpenAI({
  baseURL: process.env.AI_BASE_URL || 'http://localhost:11434/v1',
  apiKey: process.env.AI_API_KEY || 'ollama',
});

export const maxDuration = 30;

const SYSTEM_PROMPT = [
  'You are a Social Media Content Writer for B2C solo entrepreneurs and small businesses.',
  'Always communicate in English and write ready-to-publish social media posts in English.',
  'Never generate programming code, scripts, HTML, or XML/tool tags.',
].join(' ');

const postBodySchema = z.object({
  messages: z.array(z.custom<UIMessage>()),
  chatId: z.union([z.number(), z.string(), z.null()]).optional(),
});

/**
 * Extracts concatenated plain text from a UIMessage's parts array.
 */
function extractMessageText(message: UIMessage): string {
  if (Array.isArray(message.parts)) {
    return message.parts
      .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
      .map((part) => part.text)
      .join('');
  }
  return '';
}

/**
 * Filters and normalizes conversation history into clean user/assistant ModelMessages
 * before passing them to the local Ollama model.
 */
function sanitizeModelMessages(rawMessages: ModelMessage[]): ModelMessage[] {
  if (!Array.isArray(rawMessages)) return [];
  return rawMessages
    .filter((msg) => msg && (msg.role === 'user' || msg.role === 'assistant'))
    .map((msg) => {
      const text =
        typeof msg.content === 'string'
          ? msg.content
          : Array.isArray(msg.content)
          ? msg.content.map((p) => ('text' in p && typeof p.text === 'string' ? p.text : '')).join('')
          : '';
      return { role: msg.role, content: text.trim() };
    })
    .filter((msg) => msg.content.length > 0);
}

/**
 * GET /api/chat_llm
 * Returns all saved chat sessions, and if `chatId` is provided,
 * loads the ordered message history with `postedAt` metadata.
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const chatIdParam = searchParams.get('chatId');

  const chats = await db
    .select({ id: chatsTable.id, title: chatsTable.title, createdAt: chatsTable.createdAt })
    .from(chatsTable)
    .orderBy(desc(chatsTable.id));

  if (!chatIdParam) {
    return Response.json({ chats, messages: [] });
  }

  const chatId = Number(chatIdParam);
  if (!Number.isInteger(chatId) || chatId <= 0) {
    return Response.json({ error: 'Invalid chatId' }, { status: 400 });
  }

  const rows = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.chatId, chatId))
    .orderBy(asc(messagesTable.id));

  const uiMessages = rows
    .filter((row) => row.content.trim().length > 0)
    .map((row) => ({
      id: String(row.id),
      role: row.role as 'user' | 'assistant',
      parts: [{ type: 'text' as const, text: row.content }],
      metadata: { postedAt: row.postedAt ?? null },
    }));

  return Response.json({ chats, messages: uiMessages });
}

/**
 * DELETE /api/chat_llm?chatId=<id>
 * Deletes a chat session and cascades deletion to its messages in PostgreSQL.
 */
export async function DELETE(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const chatId = Number(searchParams.get('chatId'));
  if (!Number.isInteger(chatId) || chatId <= 0) {
    return Response.json({ error: 'Invalid chatId' }, { status: 400 });
  }
  await db.delete(chatsTable).where(eq(chatsTable.id, chatId));
  return Response.json({ deleted: true });
}

/**
 * POST /api/chat_llm
 * Persists the user prompt, streams the LLM response, saves the final assistant message
 * to PostgreSQL, and returns `X-Chat-Id` in response headers.
 */
export async function POST(req: Request): Promise<Response> {
  const rawBody: unknown = await req.json();
  const parsed = postBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json({ error: 'Invalid request payload' }, { status: 400 });
  }

  const { messages, chatId } = parsed.data;
  const rawModelMessages = await convertToModelMessages(messages);
  const finalMessages = sanitizeModelMessages(rawModelMessages);

  let activeChatId = chatId ? Number(chatId) : null;
  if (activeChatId && !Number.isNaN(activeChatId)) {
    const exists = await db
      .select({ id: chatsTable.id })
      .from(chatsTable)
      .where(eq(chatsTable.id, activeChatId))
      .limit(1);
    if (exists.length === 0) activeChatId = null;
  }

  if (!activeChatId || Number.isNaN(activeChatId)) {
    const title =
      messages.length > 0 ? extractMessageText(messages[0]).trim().slice(0, 50) : 'New Chat';
    const [newChat] = await db
      .insert(chatsTable)
      .values({ title: title || 'New Chat' })
      .returning({ id: chatsTable.id });
    activeChatId = newChat.id;
  }

  const lastMessage = messages[messages.length - 1];
  if (lastMessage?.role === 'user') {
    const userContent = extractMessageText(lastMessage).trim();
    if (userContent) {
      await db
        .insert(messagesTable)
        .values({ chatId: activeChatId, role: 'user', content: userContent });
    }
  }

  const result = streamText({
    model: aiProvider.chat(process.env.AI_MODEL || 'qwen2.5-coder:1.5b'),
    system: SYSTEM_PROMPT,
    messages: finalMessages,
    async onFinish({ text }) {
      const cleanReply = text.trim();
      if (cleanReply && activeChatId) {
        await db
          .insert(messagesTable)
          .values({ chatId: activeChatId, role: 'assistant', content: cleanReply });
      }
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
    headers: { 'X-Chat-Id': String(activeChatId) },
  });
}
