'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest } from '@/lib/api';
import { Sparkles, X, Send, Loader2, CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  actions?: { tool: string; summary: string; success: boolean }[];
}

const QUICK_PROMPTS = [
  'List my projects & suggest improvements',
  'Create a PostgreSQL DB & show connection guide',
  'Create an Edge Function for webhooks',
  'How do I connect my app to DB & S3?',
];

export default function AiDeployChat() {
  const { activeTeam, user } = useAppStore();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Hi! I am your KH-Cloud AI Deploy Assistant. I can inspect your project logs, suggest fixes, deploy websites, create PostgreSQL/MySQL/Redis databases, create Edge Functions, and guide you on connecting everything — strictly scoped to your current team workspace.',
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  if (!user || !activeTeam) return null;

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
            width: '400px',
            maxWidth: 'calc(100vw - 32px)',
            height: '560px',
            maxHeight: 'calc(100vh - 48px)',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: '#0e1015',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '14px',
            boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            overflow: 'hidden',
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
            <button
              onClick={() => setOpen(false)}
              style={{ background: 'none', border: 'none', color: '#8a929e', cursor: 'pointer', padding: '4px' }}
              aria-label="Close AI Assistant"
            >
              <X size={16} />
            </button>
          </div>

          {/* Messages */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '88%',
                  backgroundColor: m.role === 'user' ? '#4f46e5' : '#161922',
                  border: m.role === 'user' ? 'none' : '1px solid rgba(255,255,255,0.06)',
                  color: '#f1f3f6',
                  borderRadius: '10px',
                  padding: '9px 12px',
                  fontSize: '12px',
                  lineHeight: 1.5,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {m.actions && m.actions.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '6px' }}>
                    {m.actions.map((a, aIdx) => (
                      <div
                        key={aIdx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '10px',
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
                {m.content}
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
            {QUICK_PROMPTS.map((q) => (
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
