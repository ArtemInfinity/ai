import { describe, expect, test, vi, afterAll } from 'vitest';
import { POST } from './route';
import { db } from '@/db';
import { chatsTable, messagesTable } from '@/db/schema';
import { eq, like } from 'drizzle-orm';

// Mock the AI SDK stream so we test real PostgreSQL writes without needing Ollama running
vi.mock('ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ai')>();
  return {
    ...actual,
    convertToModelMessages: vi.fn(async (msgs) => msgs),
    streamText: vi.fn(({ onFinish }) => {
      // Simulate the LLM finishing generation and triggering the DB save callback
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue({ type: 'text-delta', textDelta: 'Mocked Qwen post for X!' });
          controller.close();
          if (onFinish) {
            await onFinish({ text: 'Mocked Qwen post for X!' });
          }
        },
      });
      return { stream };
    }),
  };
});

describe('POST /api/chat_ollama -> PostgreSQL Integration', () => {
  const uniquePrompt = `Test DB Prompt ${Date.now()}`;

  // Clean up test records from ai_db after the test completes
  afterAll(async () => {
    await db.delete(chatsTable).where(like(chatsTable.title, 'Test DB Prompt%'));
  });

  test('should create a chat session and save user & assistant messages in ai_db', async () => {
    // 1. Send a mock POST request to the route handler
    const req = new Request('http://localhost:3000/api/chat_ollama', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          {
            id: 'test-msg-1',
            role: 'user',
            parts: [{ type: 'text', text: uniquePrompt }],
          },
        ],
      }),
    });

    const response = await POST(req);
    expect(response.status).toBe(200);

    // Consume the stream so onFinish completes its database write
    await response.text();

    // 2. Verify the chat row was created in public.chats
    const savedChats = await db
      .select()
      .from(chatsTable)
      .where(eq(chatsTable.title, uniquePrompt.slice(0, 50)));

    expect(savedChats.length).toBe(1);
    const createdChatId = savedChats[0].id;

    // 3. Verify both 'user' and 'assistant' rows were saved in public.messages
    const savedMessages = await db
      .select()
      .from(messagesTable)
      .where(eq(messagesTable.chatId, createdChatId));

    expect(savedMessages.length).toBe(2);
    expect(savedMessages[0]).toMatchObject({
      chatId: createdChatId,
      role: 'user',
      content: uniquePrompt,
    });
    expect(savedMessages[1]).toMatchObject({
      chatId: createdChatId,
      role: 'assistant',
      content: 'Mocked Qwen post for X!',
    });
  });
});
