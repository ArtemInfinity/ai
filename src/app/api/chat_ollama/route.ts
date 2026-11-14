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

const SYSTEM_PROMPT =
  'You are a Social Media Content Distribution Agent for US users. Write engaging posts for Telegram, X, and Facebook. Never generate programming code, scripts, or HTML.';

const postBodySchema = z.object({
  messages: z.array(z.custom<UIMessage>()),
  chatId: z.union([z.number(), z.string(), z.null()]).optional(),
});

interface ChatListItem {
  id: number;
  title: string;
  createdAt: Date | null;
}

interface GetChatResponse {
  chats: ChatListItem[];
  messages: UIMessage[];
}

function extractMessageText(message: UIMessage): string {
  if (Array.isArray(message.parts)) {
    return message.parts
      .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
      .map((part) => part.text)
      .join('');
  }
  const legacyContent = (message as unknown as { content?: unknown }).content;
  return typeof legacyContent === 'string' ? legacyContent : '';
}

function sanitizeModelMessages(rawMessages: ModelMessage[]): ModelMessage[] {
  if (!Array.isArray(rawMessages)) return [];

  const sanitized: ModelMessage[] = [];

  for (const msg of rawMessages) {
    if (!msg || (msg.role !== 'user' && msg.role !== 'assistant')) continue;

    let textContent = '';
    if (typeof msg.content === 'string') {
      textContent = msg.content;
    } else if (Array.isArray(msg.content)) {
      textContent = msg.content
        .map((part) => ('text' in part && typeof part.text === 'string' ? part.text : ''))
        .join('');
    }

    const trimmed = textContent.trim();
    if (!trimmed) continue;

    sanitized.push({
      role: msg.role,
      content: trimmed,
    });
  }

  return sanitized;
}

// 1. Load saved chats list and messages for the selected chatId
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const chatIdParam = searchParams.get('chatId');

  const chats: ChatListItem[] = await db
    .select({
      id: chatsTable.id,
      title: chatsTable.title,
      createdAt: chatsTable.createdAt,
    })
    .from(chatsTable)
    .orderBy(desc(chatsTable.id));

  if (!chatIdParam) {
    const payload: GetChatResponse = { chats, messages: [] };
    return Response.json(payload);
  }

  const chatId = Number(chatIdParam);
  if (!Number.isInteger(chatId) || chatId <= 0) {
    return Response.json({ error: 'Invalid chatId parameter' }, { status: 400 });
  }

  const rows = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.chatId, chatId))
    .orderBy(asc(messagesTable.id));

  const uiMessages: UIMessage[] = rows
    .filter((row) => row.content && row.content.trim().length > 0)
    .map((row) => ({
      id: String(row.id),
      role: row.role as 'user' | 'assistant' | 'system',
      parts: [{ type: 'text', text: row.content }],
    }));

  const payload: GetChatResponse = { chats, messages: uiMessages };
  return Response.json(payload);
}

// 2. Delete a chat session (cascades to messages automatically)
export async function DELETE(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const chatIdParam = searchParams.get('chatId');

  if (!chatIdParam) {
    return Response.json({ error: 'chatId is required' }, { status: 400 });
  }

  const chatId = Number(chatIdParam);
  if (!Number.isInteger(chatId) || chatId <= 0) {
    return Response.json({ error: 'Invalid chatId parameter' }, { status: 400 });
  }

  await db.delete(chatsTable).where(eq(chatsTable.id, chatId));
  return Response.json({ deleted: true });
}

// 3. Process new message, reuse or create chatId, and stream response
export async function POST(req: Request): Promise<Response> {
  const rawBody: unknown = await req.json();
  const parsed = postBodySchema.safeParse(rawBody);

  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid request payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { messages, chatId } = parsed.data;
  const rawModelMessages = await convertToModelMessages(messages);
  const sanitizedMessages = sanitizeModelMessages(rawModelMessages);
  const finalMessages = sanitizedMessages.length > 0 ? sanitizedMessages : rawModelMessages;

  let activeChatId: number | null =
    chatId !== undefined && chatId !== null && chatId !== '' ? Number(chatId) : null;

  if (!activeChatId || Number.isNaN(activeChatId)) {
    const firstUserText =
      messages.length > 0 ? extractMessageText(messages[0]).trim().slice(0, 50) : 'New Chat';
    const [newChat] = await db
      .insert(chatsTable)
      .values({ title: firstUserText || 'New Chat' })
      .returning({ id: chatsTable.id });
    activeChatId = newChat.id;
  }

  const lastMessage = messages[messages.length - 1];
  if (lastMessage && lastMessage.role === 'user') {
    const userContent = extractMessageText(lastMessage).trim();
    if (userContent) {
      await db.insert(messagesTable).values({
        chatId: activeChatId,
        role: 'user',
        content: userContent,
      });
    }
  }

  const result = streamText({
    model: aiProvider.chat(process.env.AI_MODEL || 'qwen2.5-coder:1.5b'),
    system: SYSTEM_PROMPT,
    messages: finalMessages,
    async onFinish({ text }) {
      const cleanReply = text.trim();
      if (cleanReply && activeChatId) {
        await db.insert(messagesTable).values({
          chatId: activeChatId,
          role: 'assistant',
          content: cleanReply,
        });
      }
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
    headers: {
      'X-Chat-Id': String(activeChatId),
    },
  });
}
