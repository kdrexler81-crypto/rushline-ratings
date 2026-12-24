// src/components/CoachEmailModal.jsx
import React, { useState, useEffect } from 'react';
import { Mail, ExternalLink, XCircle, Check, Sparkles } from 'lucide-react';
import { getBestEverMetrics } from '../utils/bestMetrics';
import { getPlayerProfileUrl } from '../config/site';
import { buildFriendlyIntroTemplate } from '../utils/outreachTemplates';

const displayFont = { fontFamily: "'Inter', sans-serif" };

export const buildCoachEmailPayload = (college, athlete) => {
  if (!college) return { to: '', subject: '', body: '' };
  const coachLastName =
    college.coach && college.coach !== 'TBA' ? college.coach.split(' ').pop() : 'Coach';
  const name = athlete?.name || '[Athlete Name]';
  const gradYear = athlete?.gradYear || '[Grad Year]';
  const pos = athlete?.primaryPos || '[Position]';
  const state = athlete?.state || '[State]';
  const best = getBestEverMetrics(athlete);
  const score = best.dnaScore || athlete?.dnaScore || 'N/A';
  const profileUrl = getPlayerProfileUrl(athlete?.id);

  const subject = `${gradYear} Prospect - ${name} - ${pos} - RushLine Score: ${score}`;
  const body =
    `Coach ${coachLastName},\n\n` +
    `My name is ${name} and I am a ${gradYear} ${pos} from ${state}. I am very interested in ${college.name}'s women's flag football program and would love to learn more about your recruiting process.\n\n` +
    `Here are my RushLine Verified metrics:\n` +
    `- RushLine Score: ${score}/10.0\n` +
    `- 40-Yd Dash: ${best.sprint || 'N/A'}\n` +
    `- Shuttle: ${best.shuttle || 'N/A'}\n` +
    `- GPA: ${athlete?.gpa || 'N/A'}\n\n` +
    `Highlight Film: ${athlete?.hudlLink || '[Insert Hudl Link Here]'}\n` +
    `Verified Profile: ${profileUrl}\n\n` +
    `I would love to connect to discuss how I could be a fit for your program.\n\n` +
    `Best regards,\n${name}\n${athlete?.athletePhone || ''}\n${athlete?.athleteEmail || ''}`.trim();

  return { to: college.email || '', subject, body };
};

export const CoachEmailModal = ({ college, athlete, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [templateApplied, setTemplateApplied] = useState(false);
  const initialPayload = buildCoachEmailPayload(college, athlete);
  const [subject, setSubject] = useState(initialPayload.subject);
  const [body, setBody] = useState(initialPayload.body);

  useEffect(() => {
    if (!college) return;
    const next = buildCoachEmailPayload(college, athlete);
    setSubject(next.subject);
    setBody(next.body);
    setTemplateApplied(false);
    setCopied(false);
  }, [college, athlete]);

  if (!college) return null;

  const to = initialPayload.to;

  const handleUseIntroTemplate = () => {
    const firstName = String(athlete?.name || '').trim().split(/\s+/)[0] || '[First Name]';
    const gradYear = athlete?.gradYear || '[Grad Year]';
    const pos = athlete?.primaryPos || '[Position]';
    setSubject(`Intro: ${firstName} | Class of ${gradYear} ${pos} — ${college.name}`);
    setBody(
      buildFriendlyIntroTemplate(athlete, {
        coachName: college.coach,
        schoolName: college.name,
      })
    );
    setTemplateApplied(true);
  };

  const launchEmailClient = (provider) => {
    const encTo = encodeURIComponent(to);
    const encSub = encodeURIComponent(subject);
    const encBody = encodeURIComponent(body);

    if (provider === 'default') {
      window.location.href = `mailto:${to}?subject=${encSub}&body=${encBody}`;
      onClose();
      return;
    }

    const urls = {
      gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${encTo}&su=${encSub}&body=${encBody}`,
      outlook: `https://outlook.live.com/mail/0/deeplink/compose?to=${encTo}&subject=${encSub}&body=${encBody}`,
      yahoo: `https://compose.mail.yahoo.com/?to=${encTo}&subj=${encSub}&body=${encBody}`,
    };

    window.open(urls[provider], '_blank', 'noopener,noreferrer');
    onClose();
  };

  const handleCopyAll = () => {
    navigator.clipboard.writeText(`To: ${to}\nSubject: ${subject}\n\n${body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A192F]/70 backdrop-blur-sm p-4 animate-in fade-in">
      <div className="bg-white border border-slate-200/80 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="bg-[#0A192F] text-white p-6 md:p-7 flex justify-between items-center border-b border-slate-700/60">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#00E5FF]">
              Outbound Recruiting Engine
            </span>
            <h3 className="text-2xl font-bold uppercase tracking-tight mt-1 font-display">
              Email {college.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#B8C4D0] hover:text-white bg-[#132F4C] p-2 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
          >
            <XCircle size={20} />
          </button>
        </div>

        <div className="p-6 md:p-8 space-y-6">
          <p className="text-sm font-medium text-[#475569] leading-relaxed">
            Choose how you want to send your pre-written recruiting pitch to{' '}
            <span className="font-bold text-[#0A192F]">Coach {college.coach || 'Recruiting Staff'}</span> ({to}):
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => launchEmailClient('gmail')}
              className="min-h-[44px] bg-white hover:bg-[#0A192F] text-[#0A192F] hover:text-white border border-slate-200/80 hover:border-[#0A192F] font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-sm flex items-center justify-center gap-2 transition-all shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
            >
              <Mail size={16} /> Open in Gmail
            </button>

            <button
              type="button"
              onClick={() => launchEmailClient('outlook')}
              className="min-h-[44px] bg-white hover:bg-[#0A192F] text-[#0A192F] hover:text-white border border-slate-200/80 hover:border-[#0A192F] font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-sm flex items-center justify-center gap-2 transition-all shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
            >
              <Mail size={16} /> Open in Outlook
            </button>

            <button
              type="button"
              onClick={() => launchEmailClient('yahoo')}
              className="min-h-[44px] bg-white hover:bg-[#0A192F] text-[#0A192F] hover:text-white border border-slate-200/80 hover:border-[#0A192F] font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-sm flex items-center justify-center gap-2 transition-all shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
            >
              <Mail size={16} /> Open in Yahoo
            </button>

            <button
              type="button"
              onClick={() => launchEmailClient('default')}
              className="min-h-[44px] bg-white hover:bg-[#0A192F] text-[#0A192F] hover:text-white border border-slate-200/80 hover:border-[#0A192F] font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-sm flex items-center justify-center gap-2 transition-all shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
            >
              <ExternalLink size={16} /> Apple / Phone Mail
            </button>
          </div>

          <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-5">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                Message Preview
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="coach-email-use-intro-template-btn"
                  onClick={handleUseIntroTemplate}
                  className="text-xs font-bold uppercase tracking-wider bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] px-3.5 py-1.5 rounded-full transition-colors flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F]"
                >
                  <Sparkles size={13} /> {templateApplied ? 'Intro Template Ready' : 'Use Intro Template'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className="text-xs font-bold uppercase tracking-wider bg-[#0A192F] hover:bg-[#132F4C] text-[#00E5FF] px-3.5 py-1.5 rounded-full transition-colors flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                >
                  {copied ? <><Check size={13} /> Copied!</> : 'Copy Full Email'}
                </button>
              </div>
            </div>
            <p className="text-sm font-bold text-[#0A192F] truncate mb-1">
              To: <span className="font-medium text-[#475569]">{to}</span>
            </p>
            <p className="text-sm font-bold text-[#0A192F] truncate mb-3">
              Subject: <span className="font-medium text-[#475569]">{subject}</span>
            </p>
            <textarea
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              aria-label="Email message body"
              className="w-full text-sm text-[#0A192F] bg-white border border-slate-200/80 rounded-xl p-3.5 font-sans leading-relaxed focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/25"
            />
          </div>
        </div>
      </div>
    </div>
  );
};