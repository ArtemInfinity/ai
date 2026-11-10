import {
  streamText,
  convertToModelMessages,
  toUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from 'ai';
import { createOpenAI } from '@ai-sdk/openai';

// Initialize the official Vercel client, pointing it to your local Ollama instance
const aiProvider = createOpenAI({
  baseURL: process.env.AI_BASE_URL || 'http://localhost:11434/v1',
  apiKey: process.env.AI_API_KEY || 'ollama',
});

export const maxDuration = 30;

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();

  const result = streamText({
    model: aiProvider.chat(process.env.AI_MODEL || 'qwen2.5-coder:1.5b'),
    system: 'You are a Social Media Content Distribution Agent for US users. Write engaging posts for Telegram, X, and Facebook. Never generate programming code, scripts, or HTML.',
    // Convert UI messages from the frontend into ModelMessages for Ollama
    messages: await convertToModelMessages(messages),
  });

  // Pass the stream inside an options object as required by the latest AI SDK signature
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
