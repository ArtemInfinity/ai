'use client';

import { useState, useEffect, useRef } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { Button } from '@/components/ui/button';

export default function OllamaChatPage() {
  const [input, setInput] = useState('');
  const [chatId, setChatId] = useState<number | null>(null);
  const chatIdRef = useRef<number | null>(null);

  useEffect(() => {
    chatIdRef.current = chatId;
  }, [chatId]);

  const { messages, setMessages, sendMessage, status } = useChat({
    transport: new DefaultChatTransport({
      api: '/api/chat_ollama',
      fetch: async (url, options) => {
        if (options?.body && typeof options.body === 'string') {
          const parsedBody = JSON.parse(options.body);
          parsedBody.chatId = chatIdRef.current;
          options = { ...options, body: JSON.stringify(parsedBody) };
        }

        const response = await globalThis.fetch(url, options);

        // Save newly created chatId in URL and browser localStorage
        const serverChatId = response.headers.get('X-Chat-Id');
        if (serverChatId && !chatIdRef.current) {
          const numericId = Number(serverChatId);
          setChatId(numericId);
          chatIdRef.current = numericId;
          localStorage.setItem('activeOllamaChatId', String(numericId));
          window.history.replaceState(null, '', `/ollama?chatId=${numericId}`);
        }

        return response;
      },
    }),
  });

  // Restore saved messages from URL (?chatId=) or fallback to browser localStorage
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const savedId = params.get('chatId') || localStorage.getItem('activeOllamaChatId');

    if (savedId) {
      const numericId = Number(savedId);
      setChatId(numericId);
      chatIdRef.current = numericId;
      window.history.replaceState(null, '', `/ollama?chatId=${numericId}`);

      fetch(`/api/chat_ollama?chatId=${numericId}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.messages) {
            setMessages(data.messages);
          }
        });
    }
  }, [setMessages]);

  const isLoading = status === 'submitted' || status === 'streaming';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    sendMessage({ text: input });
    setInput('');
  };

  const handleNewChat = () => {
    setChatId(null);
    chatIdRef.current = null;
    setMessages([]);
    localStorage.removeItem('activeOllamaChatId');
    window.history.replaceState(null, '', '/ollama');
  };

  return (
    <div className="flex flex-col h-screen w-full max-w-2xl lg:max-w-5xl xl:max-w-6xl mx-auto p-4">
      <header className="flex items-center justify-between border-b pb-4 mb-4">
        <div>
          <h1 className="text-2xl font-bold">Social Media AI Agent (Local Qwen 1.5B)</h1>
          <p className="text-sm text-muted-foreground">
            {chatId ? `Session #${chatId} · Saved in PostgreSQL` : 'New Session · Connected to local Ollama'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleNewChat} disabled={isLoading}>
          New Chat
        </Button>
      </header>

      {/* Chat History Container */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-2">
        {messages.length === 0 && (
          <div className="text-center text-muted-foreground mt-10">
            Ask the agent to write a post for X, Telegram, or Facebook!
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`p-3 rounded-lg max-w-[85%] lg:max-w-[75%] ${
              m.role === 'user'
                ? 'bg-primary text-primary-foreground ml-auto'
                : 'bg-muted text-foreground'
            }`}
          >
            <div className="text-xs font-semibold mb-1 opacity-70">
              {m.role === 'user' ? 'You' : 'AI Agent'}
            </div>
            <div className="whitespace-pre-wrap text-sm">
              {m.parts.map((part, index) =>
                part.type === 'text' ? <span key={index}>{part.text}</span> : null
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Input Form */}
      <form onSubmit={handleSubmit} className="flex gap-2 pt-4 border-t mt-4">
        <input
          className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Write a promotional tweet for our new product..."
          disabled={isLoading}
        />
        <Button type="submit" disabled={isLoading || !input.trim()}>
          {isLoading ? 'Thinking...' : 'Send'}
        </Button>
      </form>
    </div>
  );
}
