'use client';

import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useAppStore } from '@/lib/store';
import { apiRequest } from '@/lib/api';
import {
  Sparkles,
  X,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Maximize2,
  Minimize2,
  Trash2,
} from 'lucide-react';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  actions?: { tool: string; summary: string; success: boolean }[];
}

const TAB_PROMPTS: Record<string, string[]> = {
  projects: [
    'Help me configure & deploy a new website',
    'List my projects & suggest improvements',
    'Inspect my latest failed deploy & fix it',
    'How do I connect my app to DB & S3?',
  ],
  databases: [
    'Create a PostgreSQL DB & show connection guide',
    'Create a Redis cache & show REDIS_URL setup',
    'List my databases & how to connect them',
  ],
  'edge-functions': [
    'Create an Edge Function for webhooks',
    'Write an Edge Function that calls external API',
    'List my Edge Functions & invocation guide',
  ],
  storage: [
    'How do I connect my app to S3 storage?',
    'List my storage buckets & access guide',
  ],
};

const DEFAULT_PROMPTS = TAB_PROMPTS.projects;

const markdownComponents: React.ComponentProps<typeof ReactMarkdown>['components'] = {
  h1: ({ children }) => <h1 className="text-sm font-semibold text-[#1D1F20] mt-2.5 mb-1.5">{children}</h1>,
  h2: ({ children }) => <h2 className="text-[13px] font-semibold text-[#1D1F20] mt-2.5 mb-1">{children}</h2>,
  h3: ({ children }) => <h3 className="text-[13px] font-semibold text-[#4A5568] mt-2 mb-1">{children}</h3>,
  h4: ({ children }) => <h4 className="text-xs font-semibold text-[#4A5568] mt-1.5 mb-1">{children}</h4>,
  p: ({ children }) => <p className="my-1.5 leading-relaxed text-[#1D1F20]">{children}</p>,
  ul: ({ children }) => <ul className="my-1.5 pl-4 list-disc space-y-0.5 text-[#1D1F20]">{children}</ul>,
  ol: ({ children }) => <ol className="my-1.5 pl-4 list-decimal space-y-0.5 text-[#1D1F20]">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-[#1D1F20]">{children}</strong>,
  hr: () => <hr className="border-t border-[#E2E5E9] my-2.5" />,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-[#F6821F] pl-3 my-2 text-[#4A5568]">
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#0051C3] underline hover:text-[#003E99]"
    >
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto my-2 rounded-md border border-[#E2E5E9]">
      <table className="w-full border-collapse text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-[#F7F8FA]">{children}</thead>,
  th: ({ children }) => (
    <th className="text-left px-2.5 py-1.5 font-semibold text-[#1D1F20] border-b border-[#E2E5E9] whitespace-nowrap">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-2.5 py-1.5 border-b border-[#E5E7EB] text-[#4A5568] align-top">
      {children}
    </td>
  ),
  pre: ({ children }) => (
    <pre className="bg-[#FAFBFB] border border-[#E2E5E9] rounded-md p-3 overflow-x-auto my-2 text-xs text-[#1D1F20]">
      {children}
    </pre>
  ),
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className?.includes('language-'));
    if (isBlock) {
      return (
        <code className={`${className || ''} font-mono text-[#1D1F20]`} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="bg-[#F1F3F5] border border-[#E2E5E9] px-1 py-0.5 rounded font-mono text-[11.5px] text-[#1D1F20]"
        {...props}
      >
        {children}
      </code>
    );
  },
};

const INITIAL_MESSAGE: ChatMessage = {
  role: 'assistant',
  content:
    'Hi! I am your **KH Cloud AI Deploy Assistant**. I can inspect your project logs, suggest fixes, deploy websites, create PostgreSQL/MySQL/Redis databases, create Edge Functions, and guide you on connecting everything — strictly scoped to your current team workspace.',
};

export default function AiDeployChat() {
  const { activeTeam, user, activeTab, selectedProjectId, selectedBucketId, projectsCache } = useAppStore();
  const contextLabel =
    selectedProjectId && projectsCache
      ? projectsCache.find((p: any) => p.id === selectedProjectId)?.name || activeTeam?.name
      : activeTeam?.name;
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  useEffect(() => {
    const onAiOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ prompt?: string }>).detail;
      setOpen(true);
      if (detail?.prompt) {
        setInput(detail.prompt);
      }
    };
    window.addEventListener('kh-ai-open', onAiOpen);
    return () => window.removeEventListener('kh-ai-open', onAiOpen);
  }, []);

  if (!user || !activeTeam) return null;

  const quickPrompts = TAB_PROMPTS[activeTab] || DEFAULT_PROMPTS;

  const sendMessage = async (text?: string) => {
    const prompt = (text ?? input).trim();
    if (!prompt || loading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: prompt }];
    setMessages(nextMessages);
    if (!text) setInput('');
    setLoading(true);

    try {
      const payloadMessages = nextMessages.map((m) => ({ role: m.role, content: m.content }));
      const data = await apiRequest('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          teamId: activeTeam.id,
          messages: payloadMessages,
          context: {
            activeTab,
            selectedProjectId,
            selectedBucketId,
          },
        }),
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.reply || 'Done.',
          actions: data.actionsExecuted || [],
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Error: ${err.message || 'Failed to reach AI Assistant.'}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 h-10 px-4 rounded-full bg-[#F6821F] hover:bg-[#E06D0B] text-white text-[13px] font-semibold shadow-lg transition-all"
        >
          <Sparkles size={15} />
          <span>AI Assistant</span>
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end pointer-events-none">
          {/* Subtle backdrop on mobile */}
          <div
            className="fixed inset-0 bg-slate-900/20 pointer-events-auto sm:bg-transparent"
            onClick={() => setOpen(false)}
          />

          {/* Docked Slide-Over Drawer (matches mockup_ai_assistant) */}
          <aside
            className={`relative z-10 pointer-events-auto h-full bg-white border-l border-[#E5E7EB] shadow-[-8px_0_32px_rgba(15,23,42,0.08)] flex flex-col transition-all duration-200 w-full ${
              expanded ? 'sm:w-[680px]' : 'sm:w-[420px]'
            }`}
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-[#E5E7EB] bg-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#F6821F] flex items-center justify-center text-white shrink-0 shadow-sm">
                  <Sparkles size={17} />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-[#1D1F20] truncate leading-tight">
                    AI Deploy Assistant
                  </div>
                  <div className="mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F3F4F6] text-[11px] font-medium text-[#4A5568] max-w-full truncate">
                    <span className="truncate">Context: {contextLabel}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setMessages([INITIAL_MESSAGE])}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium text-[#6B7280] hover:text-[#1D1F20] hover:bg-[#F3F4F6] transition-colors"
                  title="Clear chat"
                  aria-label="Clear chat"
                >
                  <Trash2 size={13} />
                  <span className="hidden sm:inline">Clear</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="hidden sm:flex p-1.5 rounded-md text-[#6B7280] hover:text-[#1D1F20] hover:bg-[#F3F4F6] transition-colors"
                  aria-label={expanded ? 'Restore AI Assistant size' : 'Expand AI Assistant'}
                  title={expanded ? 'Restore size' : 'Expand'}
                >
                  {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-md text-[#6B7280] hover:text-[#1D1F20] hover:bg-[#F3F4F6] transition-colors"
                  aria-label="Close AI Assistant"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Quick Prompts Strip */}
            <div className="px-4 py-3 bg-white border-b border-[#F1F3F5] flex items-center gap-2 overflow-x-auto shrink-0">
              {quickPrompts.map((q, idx) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11.5px] font-medium px-3 py-1.5 rounded-full bg-white border border-[#E5E7EB] hover:border-[#F6821F] hover:text-[#C25700] text-[#374151] transition-colors shrink-0"
                >
                  {idx === 0 && <Sparkles size={11} className="text-[#F6821F] shrink-0" />}
                  <span>{q}</span>
                </button>
              ))}
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-white">
              {messages.map((m, idx) =>
                m.role === 'user' ? (
                  <div key={idx} className="flex justify-end">
                    <div className="max-w-[85%] rounded-lg px-3.5 py-2.5 bg-[#F3F4F6] text-[#1D1F20] text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={idx} className="flex items-start gap-2.5">
                    <Sparkles size={16} className="text-[#F6821F] shrink-0 mt-2.5" />
                    <div className="flex-1 min-w-0 rounded-xl p-3.5 bg-white border border-[#E5E7EB] shadow-[0_1px_2px_rgba(15,23,42,0.02)] text-[13px] leading-relaxed text-[#1D1F20] break-words">
                      {m.actions && m.actions.length > 0 && (
                        <div className="space-y-1.5 mb-3">
                          {m.actions.map((a, aIdx) => (
                            <div
                              key={aIdx}
                              className={`flex items-center gap-1.5 text-[11.5px] font-medium px-2.5 py-1.5 rounded-md border ${
                                a.success
                                  ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#16A34A]'
                                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                              }`}
                            >
                              {a.success ? (
                                <CheckCircle2 size={13} className="shrink-0" />
                              ) : (
                                <AlertCircle size={13} className="shrink-0" />
                              )}
                              <span>{a.summary}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                        {m.content}
                      </ReactMarkdown>
                    </div>
                  </div>
                )
              )}
              {loading && (
                <div className="flex items-center gap-2 text-xs text-[#6B7280] pl-6">
                  <Loader2 size={13} className="animate-spin text-[#F6821F]" />
                  <span>Thinking &amp; running workspace tools...</span>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="p-3.5 bg-white border-t border-[#E5E7EB] shrink-0"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask AI to deploy, debug, or configure..."
                  className="cf-input flex-1 h-10 text-[13px] rounded-lg"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="cf-btn-primary h-10 w-10 px-0 rounded-lg shrink-0"
                  aria-label="Send message"
                >
                  <Send size={15} />
                </button>
              </div>
              <div className="text-[11px] text-[#6B7280] text-center mt-2">
                Powered by KH Cloud AI
              </div>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}
