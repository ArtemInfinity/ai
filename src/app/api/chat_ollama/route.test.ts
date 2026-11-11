import { describe, expect, test, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { streamText, convertToModelMessages } from 'ai';

// Mock the database so unit tests don't insert dummy rows into ai_db
vi.mock('@/db', () => ({
  db: {
    insert: vi.fn(() => ({
      values: vi.fn(() => ({
        returning: vi.fn(async () => [{ id: 999 }]),
      })),
    })),
  },
}));


// Mock the 'ai' package so unit tests run fast without needing Ollama active
vi.mock('ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ai')>();
  return {
    ...actual,
    streamText: vi.fn(() => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: 'text-delta', textDelta: 'Mocked post for X!' });
          controller.close();
        },
      }),
    })),
    convertToModelMessages: vi.fn(async (msgs) => msgs),
  };
});

describe('POST /api/chat_ollama', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('should enforce anti-code-generation system prompt and return a stream response', async () => {
    // 1. Prepare a mock UIMessage payload matching @ai-sdk/react format
    const mockRequest = new Request('http://localhost:3000/api/chat_ollama', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          {
            id: 'msg-1',
            role: 'user',
            parts: [{ type: 'text', text: 'Write a short post for X about AI.' }],
          },
        ],
      }),
    });

    // 2. Execute the route handler directly
    const response = await POST(mockRequest);

    // 3. Verify HTTP response and streaming headers
    expect(response.status).toBe(200);
    expect(response.body).toBeDefined();

    // 4. Verify message conversion and strict system instructions
    expect(convertToModelMessages).toHaveBeenCalledTimes(1);
    expect(streamText).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining('Never generate programming code, scripts, or HTML.'),
      })
    );
  });

  test('should throw or reject on malformed JSON body', async () => {
    const badRequest = new Request('http://localhost:3000/api/chat_ollama', {
      method: 'POST',
      body: 'invalid-json',
    });

    await expect(POST(badRequest)).rejects.toThrow();
  });
});
