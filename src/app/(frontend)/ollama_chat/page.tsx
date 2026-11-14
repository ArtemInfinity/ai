'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { ChatSidebar, type ChatSession } from './_components/ChatSidebar';
import { ChatInput } from './_components/ChatInput';

interface GetChatApiResponse {
  chats?: ChatSession[];
  messages?: UIMessage[];
}

function OllamaChatContent() {
  const searchParams = useSearchParams();

  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<number | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [input, setInput] = useState('');

  const activeChatIdRef = useRef<number | null>(null);
  const isInitializedRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  const fetchChats = useCallback(async () => {
    try {
      const res = await fetch('/api/chat_ollama');
      if (!res.ok) return;
      const data: GetChatApiResponse = await res.json();
      if (Array.isArray(data.chats)) {
        setChats(data.chats);
      }
    } catch (err) {
      console.error('Failed to load chats:', err);
    }
  }, []);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/chat_ollama',
        fetch: async (url, init) => {
          const response = await globalThis.fetch(url, init);
          const headerChatId = response.headers.get('X-Chat-Id');
          if (headerChatId) {
            const parsedId = Number(headerChatId);
            if (!Number.isNaN(parsedId) && parsedId !== activeChatIdRef.current) {
              setActiveChatId(parsedId);
              localStorage.setItem('activeOllamaChatId', String(parsedId));
              window.history.replaceState(null, '', `/ollama_chat?chatId=${parsedId}`);
              fetchChats();
            }
          }
          return response;
        },
      }),
    [fetchChats]
  );

  const { messages, setMessages, sendMessage, status, stop } = useChat({
    transport,
    onFinish: () => {
      fetchChats();
    },
  });

  const isLoading = status === 'submitted' || status === 'streaming';

  const loadChatMessages = useCallback(
    async (id: number) => {
      try {
        const res = await fetch(`/api/chat_ollama?chatId=${id}`);
        if (!res.ok) return;
        const data: GetChatApiResponse = await res.json();
        if (Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      } catch (err) {
        console.error('Failed to load messages:', err);
      }
    },
    [setMessages]
  );

  useEffect(() => {
    if (isInitializedRef.current) return;
    isInitializedRef.current = true;

    fetchChats();
    const urlId = searchParams.get('chatId');
    const storedId = localStorage.getItem('activeOllamaChatId');
    const resolvedId = urlId ? Number(urlId) : storedId ? Number(storedId) : null;

    if (resolvedId && !Number.isNaN(resolvedId)) {
      setActiveChatId(resolvedId);
      loadChatMessages(resolvedId);
    }
  }, [fetchChats, loadChatMessages, searchParams]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    setInput('');
    sendMessage(
      { text: trimmed },
      { body: { chatId: activeChatId } }
    );
  };

  const handleSelectChat = (id: number) => {
    if (id === activeChatId) return;
    setActiveChatId(id);
    localStorage.setItem('activeOllamaChatId', String(id));
    window.history.replaceState(null, '', `/ollama_chat?chatId=${id}`);
    loadChatMessages(id);
  };

  const handleNewChat = () => {
    setActiveChatId(null);
    setMessages([]);
    localStorage.removeItem('activeOllamaChatId');
    window.history.replaceState(null, '', '/ollama_chat');
  };

  const handleDeleteChat = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this chat?')) return;

    try {
      const res = await fetch(`/api/chat_ollama?chatId=${id}`, { method: 'DELETE' });
      if (res.ok) {
        setChats((prev) => prev.filter((c) => c.id !== id));
        if (activeChatId === id) {
          handleNewChat();
        }
      }
    } catch (err) {
      console.error('Failed to delete chat:', err);
    }
  };

  return (
    <div className="flex h-screen w-full bg-white text-slate-900 overflow-hidden font-sans">
      <ChatSidebar
        chats={chats}
        activeChatId={activeChatId}
        isOpen={isSidebarOpen}
        onToggle={() => setIsSidebarOpen((prev) => !prev)}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
      />

      <main className="relative flex-1 flex flex-col h-full overflow-hidden">
        <header className="w-full py-5 px-6 text-center shrink-0">
          <h1 className="text-xl font-semibold tracking-tight text-slate-800">
            Social Media AI Agent
          </h1>
        </header>

        <div className="flex-1 overflow-y-auto px-4 pb-56">
          <div className="max-w-3xl mx-auto space-y-6">
            {messages.length === 0 ? (
              <div className="mt-20 text-center space-y-2">
                <p className="text-2xl font-medium text-slate-700">
                  Ready to craft your next post
                </p>
                <p className="text-base text-slate-400">
                  Draft content for X/Twitter, Telegram, and Facebook
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const textContent = Array.isArray(m.parts)
                  ? m.parts
                      .filter(
                        (part): part is { type: 'text'; text: string } => part.type === 'text'
                      )
                      .map((part) => part.text)
                      .join('')
                  : '';

                return (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-3xl px-5 py-3.5 text-lg leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-[#f0f4f9] text-slate-900'
                          : 'bg-transparent text-slate-800'
                      }`}
                    >
                      {textContent}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        <ChatInput
          input={input}
          isLoading={isLoading}
          onChange={setInput}
          onSubmit={handleSend}
          onStop={stop}
        />
      </main>
    </div>
  );
}

export default function OllamaChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center text-slate-500">
          Loading...
        </div>
      }
    >
      <OllamaChatContent />
    </Suspense>
  );
}
