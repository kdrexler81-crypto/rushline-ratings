// src/components/SiteAssistant.jsx
import React, { useState, useRef, useEffect } from 'react';
import { MessageCircle, X, Send, Sparkles, Loader2, HelpCircle } from 'lucide-react';
import { BRAND_NAME, SUPPORT_EMAIL } from '../config/site';

const displayFont = { fontFamily: "'Inter', sans-serif" };
const MAX_SESSION_MESSAGES = 20;
const MAX_CHAR_LENGTH = 500;

const SHARED_RUSHLINE_THEME = {
  accent: '#007A99',
  accentHover: 'hover:bg-[#132F4C]',
  badgeClass: 'bg-[#132F4C] text-[#00E5FF] border-[#00E5FF]/40',
  chipHoverClass: 'hover:border-[#007A99] hover:text-[#007A99]',
  userBubbleStyle: { backgroundColor: '#0A192F' },
  buttonStyle: { backgroundColor: '#0A192F' },
};

const ROLE_THEMES = {
  scout: {
    ...SHARED_RUSHLINE_THEME,
    label: 'Scout Assistant',
    starters: [
      'How do I message an athlete?',
      'How does the Kanban board work?',
      'How do I claim my school?',
    ],
  },
  parent: {
    ...SHARED_RUSHLINE_THEME,
    label: 'Family Assistant',
    starters: [
      'How do I claim my profile?',
      'Where is the Recruiting Roadmap?',
      'How do I share my profile?',
    ],
  },
  athlete: {
    ...SHARED_RUSHLINE_THEME,
    label: 'Locker Room Assistant',
    starters: [
      'How do I claim my profile?',
      'Where is the Recruiting Roadmap?',
      'How do I share my profile?',
    ],
  },
  public: {
    ...SHARED_RUSHLINE_THEME,
    label: 'RushLine Guide',
    starters: [
      'What is a RushLine Score?',
      'How do I sign up for an evaluation?',
      'How do college scouts use this site?',
    ],
  },
};

const getThemeKey = (userRole) => {
  const role = String(userRole || '').toLowerCase();
  if (role === 'recruiter' || role === 'scout') return 'scout';
  if (role === 'parent') return 'parent';
  if (role === 'athlete') return 'athlete';
  return 'public';
};

export const SiteAssistant = ({ userRole, hasMobileBottomNav = false }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionSentCount, setSessionSentCount] = useState(0);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const themeKey = getThemeKey(userRole);
  const theme = ROLE_THEMES[themeKey];
  const isAtLimit = sessionSentCount >= MAX_SESSION_MESSAGES;

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, isOpen]);

  useEffect(() => {
    if (isOpen && !isAtLimit) {
      const timer = setTimeout(() => inputRef.current?.focus(), 120);
      return () => clearTimeout(timer);
    }
  }, [isOpen, isAtLimit]);

  const sendMessage = async (rawText) => {
    const trimmed = String(rawText || '').trim();
    if (!trimmed || loading || isAtLimit) return;

    const clipped = trimmed.slice(0, MAX_CHAR_LENGTH);
    const nextUserMsg = { role: 'user', content: clipped };
    const updatedMessages = [...messages, nextUserMsg];

    setMessages(updatedMessages);
    setInput('');
    setSessionSentCount((prev) => prev + 1);
    setLoading(true);

    try {
      let payloadMessages = updatedMessages
        .filter((m) => !m.isError)
        .slice(-8)
        .map((m) => ({
          role: m.role,
          content: String(m.content || '').slice(0, m.role === 'assistant' ? 800 : 1000),
        }));
      while (payloadMessages.length > 0 && payloadMessages[0].role !== 'user') {
        payloadMessages = payloadMessages.slice(1);
      }

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: payloadMessages,
          userRole: themeKey,
        }),
      });

      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok || !data?.reply) {
        const errorText =
          data?.error ||
          `Sorry, I had trouble answering that right now. Please try again or email ${SUPPORT_EMAIL} for help.`;
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: errorText, isError: true },
        ]);
      } else {
        setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            `Sorry, I could not connect to the RushLine AI Assistant right now. Please try again in a moment, or contact ${SUPPORT_EMAIL} if you need immediate help.`,
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <div
      className={`fixed right-4 z-40 print:hidden flex flex-col items-end ${
        hasMobileBottomNav ? 'bottom-20 md:bottom-4' : 'bottom-4'
      }`}
    >
      {/* Chat Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label={`${BRAND_NAME} AI Assistant`}
          className="mb-3 w-[calc(100vw-2rem)] sm:w-96 max-h-[min(70dvh,calc(100dvh-7rem))] bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in slide-in-from-bottom-4"
        >
          {/* Header */}
          <div className="bg-[#0A192F] text-white px-4 py-3.5 border-b border-[#132F4C] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-8 h-8 rounded-xl bg-[#132F4C] border border-[#00E5FF]/50 flex items-center justify-center shrink-0 text-[#00E5FF] shadow-xs"
              >
                <Sparkles size={16} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3
                    className="text-sm font-extrabold uppercase tracking-tight text-white truncate"
                    style={displayFont}
                  >
                    RushLine AI Assistant
                  </h3>
                  <span
                    className={`text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0 ${theme.badgeClass}`}
                  >
                    {theme.label}
                  </span>
                </div>
                <p className="text-[10px] font-medium text-[#B8C4D0] truncate">
                  Ask how to navigate {BRAND_NAME}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close AI Assistant"
              className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-[#B8C4D0] hover:text-white hover:bg-[#132F4C] transition-colors shrink-0"
            >
              <X size={18} />
            </button>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60 min-h-[240px]">
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
                  <div className="flex items-center gap-2 mb-1.5">
                    <HelpCircle size={15} style={{ color: theme.accent }} />
                    <p
                      className="text-xs font-extrabold uppercase tracking-wider text-slate-900"
                      style={displayFont}
                    >
                      How can I help today?
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Ask me where to find any feature, how to claim or share a profile, or how recruiting tools work on {BRAND_NAME}.
                  </p>
                </div>

                <div className="space-y-2">
                  <span className="block text-[10px] font-extrabold uppercase tracking-widest text-slate-400 px-1">
                    Quick Questions
                  </span>
                  <div className="flex flex-col gap-2">
                    {theme.starters.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={loading || isAtLimit}
                        onClick={() => sendMessage(prompt)}
                        className={`min-h-[44px] text-left text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-2xs transition-colors ${theme.chipHoverClass}`}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={idx}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        isUser
                          ? 'text-white rounded-br-sm font-medium shadow-xs'
                          : msg.isError
                          ? 'bg-white border border-slate-200 text-slate-700 rounded-bl-sm shadow-2xs'
                          : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-2xs'
                      }`}
                      style={isUser ? theme.userBubbleStyle : undefined}
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              })
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-3.5 py-2.5 shadow-2xs inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <Loader2 size={14} className="animate-spin" style={{ color: theme.accent }} />
                  Thinking...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input / Limit Notice */}
          <div className="p-3 bg-white border-t border-slate-200 shrink-0">
            {isAtLimit ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center space-y-1">
                <p className="text-xs font-bold text-slate-800">
                  You&apos;ve reached the 20-message limit for this session.
                </p>
                <p className="text-[11px] text-slate-500">
                  Need more help? Email{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-bold text-[#007A99] hover:underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={MAX_CHAR_LENGTH}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={loading}
                  placeholder="Ask a question..."
                  className="flex-1 min-w-0 min-h-[44px] bg-slate-50 border border-[#B8C4D0] rounded-xl px-3.5 py-2 text-base sm:text-xs font-medium text-[#0A192F] placeholder-slate-400 focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30 transition-colors"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message"
                  className="w-11 h-11 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] border border-[#00E5FF]/40 text-[#00E5FF] flex items-center justify-center shrink-0 disabled:opacity-40 transition-colors shadow-xs"
                >
                  {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                </button>
              </form>
            )}

            {!isAtLimit && sessionSentCount >= 15 && (
              <p className="text-[10px] font-semibold text-slate-400 text-right mt-1.5 pr-1">
                {MAX_SESSION_MESSAGES - sessionSentCount} messages remaining this session
              </p>
            )}
          </div>
        </div>
      )}

      {/* Compact Floating Toggle Button (compact 48x48 icon FAB on mobile < md; pill with label on md+) */}
      <button
        type="button"
        data-testid="floating-ai-fab"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? 'Close RushLine AI Assistant' : 'Open RushLine AI Assistant'}
        className="w-12 h-12 md:w-auto md:h-auto md:px-4 md:py-3 rounded-full bg-[#0A192F] hover:bg-[#132F4C] text-white shadow-xl border border-[#00E5FF]/60 flex items-center justify-center gap-2 transition-all hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] cursor-pointer"
      >
        {isOpen ? (
          <>
            <X size={18} className="text-[#00E5FF]" />
            <span className="hidden md:inline text-xs font-extrabold uppercase tracking-wider" style={displayFont}>
              Close
            </span>
          </>
        ) : (
          <>
            <MessageCircle size={18} className="text-[#00E5FF]" />
            <span className="hidden md:inline text-xs font-extrabold uppercase tracking-wider" style={displayFont}>
              Ask RushLine AI
            </span>
          </>
        )}
      </button>
    </div>
  );
};
