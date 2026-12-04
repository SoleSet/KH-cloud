'use client';

import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useAppStore } from '@/lib/store';
import { apiRequest } from '@/lib/api';
import { Sparkles, X, Send, Loader2, CheckCircle2, AlertCircle, ShieldCheck, Maximize2, Minimize2 } from 'lucide-react';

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
  h1: ({ children }) => <h1 style={{ fontSize: '16px', fontWeight: 700, color: '#fff', margin: '10px 0 6px' }}>{children}</h1>,
  h2: ({ children }) => <h2 style={{ fontSize: '14.5px', fontWeight: 700, color: '#f8fafc', margin: '10px 0 5px' }}>{children}</h2>,
  h3: ({ children }) => <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: '#e2e8f0', margin: '8px 0 4px' }}>{children}</h3>,
  h4: ({ children }) => <h4 style={{ fontSize: '12.5px', fontWeight: 600, color: '#cbd5e1', margin: '6px 0 4px' }}>{children}</h4>,
  p: ({ children }) => <p style={{ margin: '6px 0', lineHeight: 1.55 }}>{children}</p>,
  ul: ({ children }) => <ul style={{ margin: '6px 0', paddingLeft: '18px', listStyleType: 'disc' }}>{children}</ul>,
  ol: ({ children }) => <ol style={{ margin: '6px 0', paddingLeft: '18px', listStyleType: 'decimal' }}>{children}</ol>,
  li: ({ children }) => <li style={{ margin: '3px 0' }}>{children}</li>,
  strong: ({ children }) => <strong style={{ color: '#fff', fontWeight: 600 }}>{children}</strong>,
  hr: () => <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.1)', margin: '10px 0' }} />,
  blockquote: ({ children }) => (
    <blockquote style={{ borderLeft: '3px solid #7c3aed', paddingLeft: '10px', margin: '8px 0', color: '#cbd5e1' }}>
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: '#a78bfa', textDecoration: 'underline' }}>
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div style={{ overflowX: 'auto', margin: '8px 0', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>{children}</thead>,
  th: ({ children }) => (
    <th style={{ textAlign: 'left', padding: '7px 10px', fontWeight: 600, color: '#f8fafc', borderBottom: '1px solid rgba(255,255,255,0.12)', whiteSpace: 'nowrap' }}>
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td style={{ padding: '6px 10px', borderBottom: '1px solid rgba(255,255,255,0.06)', verticalAlign: 'top' }}>
      {children}
    </td>
  ),
  pre: ({ children }) => (
    <pre style={{ backgroundColor: '#0b0d12', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '8px', padding: '10px 12px', overflowX: 'auto', margin: '8px 0', fontSize: '12px' }}>
      {children}
    </pre>
  ),
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className?.includes('language-'));
    if (isBlock) {
      return <code className={className} style={{ fontFamily: 'monospace', color: '#e2e8f0' }} {...props}>{children}</code>;
    }
    return (
      <code style={{ backgroundColor: 'rgba(255,255,255,0.09)', padding: '1px 5px', borderRadius: '4px', fontFamily: 'monospace', fontSize: '11.5px', color: '#c4b5fd' }} {...props}>
        {children}
      </code>
    );
  },
};

export default function AiDeployChat() {
  const { activeTeam, user, activeTab, selectedProjectId, selectedBucketId } = useAppStore();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Hi! I am your **KH-Cloud AI Deploy Assistant**. I can inspect your project logs, suggest fixes, deploy websites, create PostgreSQL/MySQL/Redis databases, create Edge Functions, and guide you on connecting everything — strictly scoped to your current team workspace.',
    },
  ]);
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
          onClick={() => setOpen(true)}
          style={{
            position: 'fixed',
            bottom: '20px',
            right: '20px',
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            height: '42px',
            padding: '0 16px',
            borderRadius: '9999px',
            background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
            color: '#fff',
            fontSize: '13px',
            fontWeight: 600,
            border: '1px solid rgba(255,255,255,0.15)',
            boxShadow: '0 8px 28px rgba(124,58,237,0.4)',
            cursor: 'pointer',
          }}
        >
          <Sparkles size={15} />
          AI Deploy Assistant
        </button>
      )}

      {open && (
        <div
          style={{
            position: 'fixed',
            bottom: '20px',
            right: '20px',
            zIndex: 50,
            width: expanded ? 'min(1000px, calc(100vw - 32px))' : '620px',
            maxWidth: 'calc(100vw - 32px)',
            height: expanded ? 'calc(100vh - 40px)' : '720px',
            maxHeight: 'calc(100vh - 40px)',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: '#0e1015',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '14px',
            boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            overflow: 'hidden',
            transition: 'width 0.2s ease, height 0.2s ease',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 14px',
              backgroundColor: '#13161d',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#f1f3f6', fontSize: '13px', fontWeight: 600 }}>
                <Sparkles size={14} style={{ color: '#a78bfa' }} />
                AI Deploy Assistant
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#4ade80', fontSize: '10px' }}>
                <ShieldCheck size={11} />
                Isolated to {activeTeam.name}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <button
                onClick={() => setExpanded((v) => !v)}
                style={{ background: 'none', border: 'none', color: '#8a929e', cursor: 'pointer', padding: '4px' }}
                aria-label={expanded ? 'Restore AI Assistant size' : 'Expand AI Assistant'}
                title={expanded ? 'Restore size' : 'Expand'}
              >
                {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button
                onClick={() => setOpen(false)}
                style={{ background: 'none', border: 'none', color: '#8a929e', cursor: 'pointer', padding: '4px' }}
                aria-label="Close AI Assistant"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: m.role === 'user' ? '82%' : '94%',
                  backgroundColor: m.role === 'user' ? '#4f46e5' : '#161922',
                  border: m.role === 'user' ? 'none' : '1px solid rgba(255,255,255,0.06)',
                  color: '#f1f3f6',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  fontSize: '13px',
                  lineHeight: 1.55,
                  whiteSpace: m.role === 'user' ? 'pre-wrap' : 'normal',
                  wordBreak: 'break-word',
                }}
              >
                {m.actions && m.actions.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                    {m.actions.map((a, aIdx) => (
                      <div
                        key={aIdx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '11px',
                          color: a.success ? '#4ade80' : '#f87171',
                          backgroundColor: 'rgba(0,0,0,0.25)',
                          padding: '3px 7px',
                          borderRadius: '5px',
                        }}
                      >
                        {a.success ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
                        <span>{a.summary}</span>
                      </div>
                    ))}
                  </div>
                )}
                {m.role === 'assistant' ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                    {m.content}
                  </ReactMarkdown>
                ) : (
                  m.content
                )}
              </div>
            ))}
            {loading && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#8a929e', fontSize: '11px' }}>
                <Loader2 size={13} className="animate-spin" />
                Thinking &amp; running workspace tools...
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Quick prompts */}
          <div style={{ padding: '6px 12px', display: 'flex', gap: '6px', overflowX: 'auto', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            {quickPrompts.map((q) => (
              <button
                key={q}
                onClick={() => sendMessage(q)}
                disabled={loading}
                style={{
                  whiteSpace: 'nowrap',
                  fontSize: '10px',
                  padding: '4px 8px',
                  borderRadius: '9999px',
                  backgroundColor: '#171a23',
                  border: '1px solid rgba(255,255,255,0.08)',
                  color: '#c4b5fd',
                  cursor: 'pointer',
                }}
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 12px',
              backgroundColor: '#13161d',
              borderTop: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask AI to deploy, create DB, or guide..."
              style={{
                flex: 1,
                height: '34px',
                padding: '0 10px',
                borderRadius: '8px',
                backgroundColor: '#0b0d12',
                border: '1px solid rgba(255,255,255,0.09)',
                color: '#fff',
                fontSize: '12px',
                outline: 'none',
              }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              style={{
                height: '34px',
                width: '34px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '8px',
                backgroundColor: '#7c3aed',
                color: '#fff',
                border: 'none',
                cursor: 'pointer',
                opacity: loading || !input.trim() ? 0.5 : 1,
              }}
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
