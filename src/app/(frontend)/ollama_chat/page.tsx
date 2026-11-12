'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { Button } from '@/components/ui/button';
import { MessageSquare, Plus, Trash2, PanelLeft } from 'lucide-react';

type ChatSummary = {
  id: number;
  title: string;
  createdAt: string;
};

export default function OllamaChatPage() {
  const [input, setInput] = useState('');
  const [chatId, setChatId] = useState<number | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const chatIdRef = useRef<number | null>(null);

  useEffect(() => {
    chatIdRef.current = chatId;
  }, [chatId]);

  // Fetch chats list (and optionally messages for a specific chatId)
  const loadChatData = useCallback(
    async (targetId: number | null, setter: (msgs: any[]) => void) => {
      const url = targetId
        ? `/api/chat_ollama?chatId=${targetId}`
        : '/api/chat_ollama';
      const res = await fetch(url);
      const data = await res.json();
      if (data.chats) {
        setChats(data.chats);
      }
      if (targetId && data.messages) {
        setter(data.messages);
      }
    },
    []
  );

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

        const serverChatId = response.headers.get('X-Chat-Id');
        if (serverChatId && !chatIdRef.current) {
          const numericId = Number(serverChatId);
          setChatId(numericId);
          chatIdRef.current = numericId;
          localStorage.setItem('activeOllamaChatId', String(numericId));
          window.history.replaceState(null, '', `/ollama_chat?chatId=${numericId}`);

          // Refresh sidebar list so the newly created chat appears immediately
          loadChatData(null, setMessages);
        }

        return response;
      },
    }),
  });

  // Initial load: restore active chat and populate sidebar
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const savedId = params.get('chatId') || localStorage.getItem('activeOllamaChatId');

    if (savedId) {
      const numericId = Number(savedId);
      setChatId(numericId);
      chatIdRef.current = numericId;
      window.history.replaceState(null, '', `/ollama_chat?chatId=${numericId}`);
      loadChatData(numericId, setMessages);
    } else {
      loadChatData(null, setMessages);
    }
  }, [loadChatData, setMessages]);

  const isLoading = status === 'submitted' || status === 'streaming';

  // Switch to another saved chat from the sidebar in one click
  const handleSelectChat = async (selectedId: number) => {
    if (isLoading || selectedId === chatId) return;
    setChatId(selectedId);
    chatIdRef.current = selectedId;
    localStorage.setItem('activeOllamaChatId', String(selectedId));
    window.history.replaceState(null, '', `/ollama_chat?chatId=${selectedId}`);
    await loadChatData(selectedId, setMessages);
  };

  const handleNewChat = () => {
    if (isLoading) return;
    setChatId(null);
    chatIdRef.current = null;
    setMessages([]);
    localStorage.removeItem('activeOllamaChatId');
    window.history.replaceState(null, '', '/ollama_chat');
  };

  // Delete a chat session from PostgreSQL after user confirmation
  const handleDeleteChat = async (e: React.MouseEvent, idToDelete: number) => {
    e.stopPropagation();
    if (isLoading) return;

    const isConfirmed = window.confirm('Are you sure you want to delete this chat?');
    if (!isConfirmed) return;

    await fetch(`/api/chat_ollama?chatId=${idToDelete}`, { method: 'DELETE' });
    setChats((prev) => prev.filter((c) => c.id !== idToDelete));

    if (chatId === idToDelete) {
      handleNewChat();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    sendMessage({ text: input });
    setInput('');
  };

  return (
    <div className="flex h-screen w-full bg-background text-foreground overflow-hidden">
      {/* Left Sidebar: Saved Chats from PostgreSQL */}
      {sidebarOpen && (
        <aside className="w-64 lg:w-72 border-r bg-muted/30 flex flex-col h-full shrink-0">
          <div className="p-3 border-b flex items-center justify-center gap-2">
            <Button
              variant="outline"
              size="default"
              className="w-fit gap-2 font-bold border-2 border-emerald-600 text-emerald-700 dark:text-emerald-400 shadow-md shadow-emerald-600/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-base"
              onClick={handleNewChat}
              disabled={isLoading}
            >
              <Plus className="h-4 w-4" />
              New Chat
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            <div className="px-2 py-1 text-base font-semibold text-muted-foreground uppercase tracking-wider">
              Saved Chats ({chats.length})
            </div>

            {chats.length === 0 && (
              <p className="px-2 py-4 text-base text-muted-foreground">
                No saved chats yet. Start typing to create one!
              </p>
            )}

            {chats.map((chat) => {
              const isActive = chat.id === chatId;
              return (
                <div
                  key={chat.id}
                  onClick={() => handleSelectChat(chat.id)}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-lg cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'hover:bg-muted text-foreground'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <MessageSquare className="h-5 w-5 shrink-0 opacity-75" />
                    <span className="truncate">{chat.title}</span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleDeleteChat(e, chat.id)}
                    title="Delete chat"
                    className={`opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive hover:text-destructive-foreground transition-opacity ${
                      isActive ? 'text-primary-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </aside>
      )}

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col h-full min-w-0">
        <header className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center w-full">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSidebarOpen((prev) => !prev)}
              title="Toggle sidebar"
            >
              <PanelLeft className="h-5 w-5" />
            </Button>
            <div className='flex-1 text-center pr-9'>
              <h1 className="text-2xl font-bold leading-tight">
                Social Media AI Agent
              </h1>
            </div>
          </div>
        </header>

        {/* Chat History Container */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="max-w-2xl lg:max-w-4xl mx-auto space-y-4">
            {messages.length === 0 && (
              <div className="text-center text-muted-foreground text-xl">
                Ask the agent to write a post for your social network!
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
                <div className="text-base font-semibold mb-1 opacity-70">
                  {m.role === 'user' ? 'You' : 'AI Agent'}
                </div>
                <div className="whitespace-pre-wrap text-lg">
                  {m.parts.map((part, index) =>
                    part.type === 'text' ? <span key={index}>{part.text}</span> : null
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Input Form */}
        <div className="border-t p-4">
          <form
            onSubmit={handleSubmit}
            className="max-w-2xl lg:max-w-4xl mx-auto flex gap-2"
          >
            <input
              className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Write your query..."
              disabled={isLoading}
            />
            <Button type="submit" disabled={isLoading || !input.trim()} className="text-lg px-6">
              {isLoading ? 'Thinking...' : 'Send'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
