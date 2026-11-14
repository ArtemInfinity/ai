'use client';

import React, { useRef, useEffect } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ChatInputProps {
  input: string;
  isLoading: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
}

export function ChatInput({
  input,
  isLoading,
  onChange,
  onSubmit,
  onStop,
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    onSubmit();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !isLoading) {
        onSubmit();
      }
    }
  };

  return (
    <div className="absolute bottom-[100px] left-0 right-0 pointer-events-none z-20 px-4">
      <div className="max-w-3xl mx-auto pointer-events-auto">
        <form
          onSubmit={handleFormSubmit}
          className="flex items-end gap-2 bg-[#f0f4f9] focus-within:bg-white focus-within:shadow-[0_4px_24px_rgba(0,0,0,0.08)] rounded-[28px] px-5 py-3 transition-all duration-200 border-0"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Social Media AI Agent to draft a post..."
            className="w-full resize-none bg-transparent border-0 outline-none focus:ring-0 text-base text-slate-800 placeholder:text-slate-500 max-h-[180px] py-1.5 leading-relaxed"
          />

          {isLoading ? (
            <Button
              type="button"
              size="icon"
              onClick={onStop}
              className="rounded-full bg-slate-800 hover:bg-slate-700 text-white shrink-0 h-10 w-10"
              title="Stop generating"
            >
              <Square className="h-4 w-4 fill-current" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              disabled={!input.trim()}
              className="rounded-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 text-white shrink-0 h-10 w-10 transition-colors"
              title="Send message"
            >
              <ArrowUp className="h-5 w-5" />
            </Button>
          )}
        </form>
      </div>
    </div>
  );
}
