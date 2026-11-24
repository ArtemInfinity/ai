'use client';

import React from 'react';
import { PanelLeftClose, PanelLeftOpen, Plus, Trash2, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface ChatSession {
  id: number;
  title: string;
  created_at?: string;
}

interface ChatSidebarProps {
  chats: ChatSession[];
  activeChatId: number | null;
  isOpen: boolean;
  onToggle: () => void;
  onSelectChat: (id: number) => void;
  onNewChat: () => void;
  onDeleteChat: (id: number, e: React.MouseEvent) => void;
}

export function ChatSidebar({
  chats,
  activeChatId,
  isOpen,
  onToggle,
  onSelectChat,
  onNewChat,
  onDeleteChat,
}: ChatSidebarProps) {
  return (
    <aside
      className={`relative flex flex-col bg-[#f0f4f9] text-slate-800 transition-all duration-300 ease-in-out shrink-0 ${
        isOpen ? 'w-72' : 'w-16'
      }`}
    >
      <div className="flex items-center justify-between p-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggle}
          className="text-slate-600 hover:bg-slate-200/70 rounded-full"
          title={isOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          {isOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
        </Button>
      </div>

      <div className="px-3 mb-4">
        <Button
          onClick={onNewChat}
          variant="outline"
          className={`w-full border-emerald-600 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-full transition-all ${
            isOpen ? 'justify-start px-4 gap-2' : 'justify-center px-0'
          }`}
        >
          <Plus className="h-5 w-5 shrink-0" />
          {isOpen && <span className="font-medium truncate">New Chat</span>}
        </Button>
      </div>

      {isOpen && (
        <div className="flex-1 overflow-y-auto px-3 space-y-1">
          <div className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Saved Chats
          </div>
          {chats.length === 0 ? (
            <p className="px-3 text-sm text-slate-400">No saved chats yet</p>
          ) : (
            chats.map((chat) => {
              const isActive = chat.id === activeChatId;
              return (
                <div
                  key={chat.id}
                  onClick={() => onSelectChat(chat.id)}
                  className={`group flex items-center justify-between px-3 py-2.5 rounded-full cursor-pointer text-sm transition-colors ${
                    isActive
                      ? 'bg-[#d3e3fd] text-slate-900 font-medium'
                      : 'text-slate-700 hover:bg-slate-200/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 overflow-hidden">
                    <MessageSquare className="h-4 w-4 shrink-0 text-slate-500" />
                    <span className="truncate">{chat.title || `Chat #${chat.id}`}</span>
                  </div>
                  <button
                    onClick={(e) => onDeleteChat(chat.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 rounded-full transition-opacity"
                    title="Delete chat"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </aside>
  );
}
