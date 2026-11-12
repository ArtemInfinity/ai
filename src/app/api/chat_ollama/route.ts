import {
  streamText,
  convertToModelMessages,
  toUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { db } from '@/db';
import { chatsTable, messagesTable } from '@/db/schema';
import { eq, asc, desc } from 'drizzle-orm';

const aiProvider = createOpenAI({
  baseURL: process.env.AI_BASE_URL || 'http://localhost:11434/v1',
  apiKey: process.env.AI_API_KEY || 'ollama',
});

export const maxDuration = 30;

function extractMessageText(message: UIMessage): string {
  return message.parts
    .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
    .map((part) => part.text)
    .join('');
}

// 1. Load saved chats list and messages for the selected chatId
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const chatIdParam = searchParams.get('chatId');

  // Always fetch the list of all chats ordered from newest to oldest
  const chats = await db
    .select({
      id: chatsTable.id,
      title: chatsTable.title,
      createdAt: chatsTable.createdAt,
    })
    .from(chatsTable)
    .orderBy(desc(chatsTable.id));

  if (!chatIdParam) {
    return Response.json({ chats, messages: [] });
  }

  const chatId = Number(chatIdParam);
  const rows = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.chatId, chatId))
    .orderBy(asc(messagesTable.id));

  const uiMessages: UIMessage[] = rows.map((row) => ({
    id: String(row.id),
    role: row.role as 'user' | 'assistant' | 'system',
    parts: [{ type: 'text', text: row.content }],
  }));

  return Response.json({ chats, messages: uiMessages });
}

// 2. Delete a chat session (cascades to messages automatically)
export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const chatIdParam = searchParams.get('chatId');

  if (!chatIdParam) {
    return Response.json({ error: 'chatId is required' }, { status: 400 });
  }

  await db.delete(chatsTable).where(eq(chatsTable.id, Number(chatIdParam)));
  return Response.json({ deleted: true });
}

// 3. Process new message, reuse or create chatId, and stream response
export async function POST(req: Request) {
  const { messages, chatId }: { messages: UIMessage[]; chatId?: number } = await req.json();

  let activeChatId = chatId;
  if (!activeChatId) {
    const firstUserText = messages.length > 0 ? extractMessageText(messages[0]).slice(0, 50) : 'New Chat';
    const [newChat] = await db
      .insert(chatsTable)
      .values({ title: firstUserText || 'New Chat' })
      .returning({ id: chatsTable.id });
    activeChatId = newChat.id;
  }

  const lastMessage = messages[messages.length - 1];
  if (lastMessage && lastMessage.role === 'user') {
    const userContent = extractMessageText(lastMessage);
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
    system: 'You are a Social Media Content Distribution Agent for US users. Write engaging posts for Telegram, X, and Facebook. Never generate programming code, scripts, or HTML.',
    messages: await convertToModelMessages(messages),
    async onFinish({ text }) {
      if (text && activeChatId) {
        await db.insert(messagesTable).values({
          chatId: activeChatId,
          role: 'assistant',
          content: text,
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
