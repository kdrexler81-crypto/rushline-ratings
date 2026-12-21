// src/components/ContactModal.jsx
import React, { useEffect, useRef, useState } from 'react';
import { X, CheckCircle2 } from 'lucide-react';
import { SUPPORT_EMAIL, getCloudFunctionUrl } from '../config/site';

const CONTACT_ROLES = [
  'Athlete',
  'Parent',
  'College Coach',
  'Event / Clinic Organizer',
  'General Inquiry',
];

const MAX_MESSAGE_LENGTH = 2000;
const MIN_MESSAGE_LENGTH = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const ContactModal = ({ isOpen, onClose }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('General Inquiry');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const nameInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    const focusTimer = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, submitting, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setName('');
      setEmail('');
      setRole('General Inquiry');
      setMessage('');
      setWebsite('');
      setSubmitting(false);
      setSubmitted(false);
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget && !submitting) {
      onClose();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const cleanName = name.replace(/[\r\n]+/g, ' ').trim();
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();

    if (!cleanName || cleanName.length > 100) {
      setError('Please enter your name (1–100 characters).');
      return;
    }
    if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!CONTACT_ROLES.includes(role)) {
      setError('Please select a role or topic.');
      return;
    }
    if (cleanMessage.length < MIN_MESSAGE_LENGTH || cleanMessage.length > MAX_MESSAGE_LENGTH) {
      setError('Please enter a message between 10 and 2,000 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(getCloudFunctionUrl('sendContactEmail'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          role,
          message: cleanMessage,
          website,
        }),
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok || !payload?.ok) {
        setError(
          payload?.error ||
            `We couldn't send your message right now. Please email ${SUPPORT_EMAIL} directly.`
        );
        return;
      }

      setSubmitted(true);
    } catch {
      setError(
        `We couldn't send your message right now. Please email ${SUPPORT_EMAIL} directly.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="contact-modal-backdrop"
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 bg-[#0A192F]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="contact-modal-title"
        data-testid="contact-modal"
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden max-h-[90vh] flex flex-col my-auto"
      >
        {/* Midnight Navy Header */}
        <div className="bg-[#0A192F] p-6 md:px-8 flex items-start justify-between gap-4 border-b border-slate-700/60">
          <div className="min-w-0">
            <h2
              id="contact-modal-title"
              className="text-xl sm:text-2xl font-bold uppercase tracking-tight text-white font-display"
            >
              Contact RushLine Ratings
            </h2>
            <p className="text-sm text-[#B8C4D0] mt-1">
              Questions about profiles, clinics, or college listings? Send us a note.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close contact dialog"
            data-testid="contact-modal-close"
            className="p-2 rounded-lg text-[#B8C4D0] hover:text-white hover:bg-[#132F4C] transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 md:p-8 overflow-y-auto">
          {submitted ? (
            <div data-testid="contact-modal-success" className="space-y-4 py-3">
              <div className="flex items-start gap-3 rounded-xl bg-slate-50 border border-[#007A99]/30 p-4">
                <CheckCircle2 size={20} className="text-[#007A99] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-bold text-[#0A192F]">
                    Message sent. We&apos;ll reply from {SUPPORT_EMAIL}.
                  </p>
                  <p className="text-xs text-slate-600">
                    Our team reviews messages during normal business hours and responds directly to the email address you provided.
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-bold uppercase tracking-wider transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {/* Visually hidden honeypot field */}
              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="sr-only"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="min-w-0">
                  <label
                    htmlFor="contact-name"
                    className="block text-xs font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                  >
                    Name
                  </label>
                  <input
                    ref={nameInputRef}
                    id="contact-name"
                    name="name"
                    type="text"
                    required
                    maxLength={100}
                    disabled={submitting}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-xl border border-[#B8C4D0] bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40 disabled:bg-slate-50"
                  />
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="contact-email"
                    className="block text-xs font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                  >
                    Email
                  </label>
                  <input
                    id="contact-email"
                    name="email"
                    type="email"
                    required
                    maxLength={254}
                    disabled={submitting}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#B8C4D0] bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40 disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="contact-role"
                  className="block text-xs font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                >
                  Role / Topic
                </label>
                <select
                  id="contact-role"
                  name="role"
                  disabled={submitting}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-xl border border-[#B8C4D0] bg-white px-3.5 py-2.5 text-sm text-[#0A192F] focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40 disabled:bg-slate-50"
                >
                  {CONTACT_ROLES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="contact-message"
                    className="block text-xs font-bold uppercase tracking-wider text-[#0A192F]"
                  >
                    Message
                  </label>
                  <span
                    data-testid="contact-message-counter"
                    className="text-[11px] font-semibold text-slate-500 tabular-nums"
                  >
                    {message.length} / {MAX_MESSAGE_LENGTH.toLocaleString()}
                  </span>
                </div>
                <textarea
                  id="contact-message"
                  name="message"
                  required
                  rows={4}
                  minLength={MIN_MESSAGE_LENGTH}
                  maxLength={MAX_MESSAGE_LENGTH}
                  disabled={submitting}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="How can we help?"
                  className="w-full rounded-xl border border-[#B8C4D0] bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40 disabled:bg-slate-50 resize-y"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  data-testid="contact-modal-error"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 space-y-1"
                >
                  <p>{error}</p>
                  {!error.includes(SUPPORT_EMAIL) && (
                    <p>
                      Need immediate help? Email{' '}
                      <a
                        href={`mailto:${SUPPORT_EMAIL}`}
                        className="underline font-bold text-[#0A192F]"
                      >
                        {SUPPORT_EMAIL}
                      </a>
                      .
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                <p className="text-[11px] text-slate-500">
                  Or email{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-semibold text-[#007A99] hover:underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={submitting}
                    className="px-4 py-2.5 rounded-xl border border-[#B8C4D0] text-xs font-bold uppercase tracking-wider text-[#0A192F] hover:bg-slate-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    data-testid="contact-modal-submit"
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] disabled:opacity-60"
                  >
                    {submitting ? 'Sending...' : 'Send Message'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
