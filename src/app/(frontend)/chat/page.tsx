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

function LLMChatContent() {
  const searchParams = useSearchParams();

  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<number | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [input, setInput] = useState('');
  const [postingId, setPostingId] = useState<string | null>(null);
  const [postedDates, setPostedDates] = useState<Record<string, string>>({});

  const activeChatIdRef = useRef<number | null>(null);
  const isInitializedRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  /**
   * Fetches all saved chat sessions for the sidebar.
   */
  const fetchChats = useCallback(async () => {
    try {
      const res = await fetch('/api/chat_llm');
      if (!res.ok) return;
      const data: GetChatApiResponse = await res.json();
      if (Array.isArray(data.chats)) {
        setChats(data.chats);
      }
    } catch (err) {
      console.error('Failed to load chats:', err);
    }
  }, []);

  /**
   * Loads persisted messages for a specific chat session from PostgreSQL.
   */
  const loadChatMessages = useCallback(
    async (id: number) => {
      try {
        const res = await fetch(`/api/chat_llm?chatId=${id}`);
        if (!res.ok) return;
        const data: GetChatApiResponse = await res.json();
        if (Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      } catch (err) {
        console.error('Failed to load messages:', err);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/chat_llm',
        fetch: async (url, init) => {
          const response = await globalThis.fetch(url, init);
          const headerChatId = response.headers.get('X-Chat-Id');
          if (headerChatId) {
            const parsedId = Number(headerChatId);
            if (!Number.isNaN(parsedId) && parsedId !== activeChatIdRef.current) {
              setActiveChatId(parsedId);
              localStorage.setItem('activeChatId', String(parsedId));
              window.history.replaceState(null, '', `/chat?chatId=${parsedId}`);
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
      if (activeChatIdRef.current) {
        loadChatMessages(activeChatIdRef.current);
      }
    },
  });

  const isLoading = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    if (isInitializedRef.current) return;
    isInitializedRef.current = true;

    fetchChats();
    const urlId = searchParams.get('chatId');
    const storedId = localStorage.getItem('activeChatId');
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
    sendMessage({ text: trimmed }, { body: { chatId: activeChatId } });
  };

  const handleSelectChat = (id: number) => {
    if (id === activeChatId) return;
    setActiveChatId(id);
    localStorage.setItem('activeChatId', String(id));
    window.history.replaceState(null, '', `/chat?chatId=${id}`);
    loadChatMessages(id);
  };

  const handleNewChat = () => {
    setActiveChatId(null);
    setMessages([]);
    setPostedDates({});
    localStorage.removeItem('activeChatId');
    window.history.replaceState(null, '', '/chat');
  };

  const handleDeleteChat = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this chat?')) return;

    try {
      const res = await fetch(`/api/chat_llm?chatId=${id}`, { method: 'DELETE' });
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

  /**
   * Sends an approved assistant response to the Mastodon publishing agent
   * and saves the returned human-readable publication timestamp in state.
   */
  const handlePostToMastodon = async (messageId: string, textContent: string) => {
    if (postingId) return;
    setPostingId(messageId);

    try {
      const numericId = Number(messageId);
      const res = await fetch('/api/agents/mastodon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: textContent,
          messageId: Number.isInteger(numericId) && numericId > 0 ? numericId : undefined,
        }),
      });

      const data = (await res.json()) as {
        success?: boolean;
        postedAt?: string;
        error?: string;
      };

      if (!res.ok || !data.success) {
        alert(data.error || 'Failed to publish post to Mastodon');
        return;
      }

      if (data.postedAt) {
        setPostedDates((prev) => ({ ...prev, [messageId]: data.postedAt! }));
      }
    } catch (err) {
      console.error('Mastodon post error:', err);
      alert('Network error while posting to Mastodon');
    } finally {
      setPostingId(null);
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
                  Draft content in English and publish directly to Mastodon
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

                const savedPostedDate =
                  postedDates[m.id] ||
                  (m.metadata as { postedAt?: string } | undefined)?.postedAt;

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
                      <div>{textContent}</div>

                      {m.role === 'assistant' && textContent && !isLoading && (
                        <div className="mt-3 flex items-center justify-end">
                          {savedPostedDate ? (
                            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-3.5 py-1.5 rounded-full">
                              Posted on Mastodon · {savedPostedDate}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={postingId === m.id}
                              onClick={() => handlePostToMastodon(m.id, textContent)}
                              className="w-fit px-4 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium border-0 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {postingId === m.id ? 'Posting...' : 'post on Mastodon'}
                            </button>
                          )}
                        </div>
                      )}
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

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center text-slate-500">
          Loading...
        </div>
      }
    >
      <LLMChatContent />
    </Suspense>
  );
}
