import React, { useState } from 'react';
import {
  Mail,
  CheckCircle2,
  AlertCircle,
  Clock,
  Shield,
  MessageSquare,
  HelpCircle,
  FileText,
  RotateCcw,
  Copy,
  ExternalLink,
} from 'lucide-react';

import { Card, PageHeader } from '../components/common/OdometerPrimitives';
import { MONETIZATION_CONFIG } from '../config/monetizationConfig';

const DEFAULT_CONTACT_EMAIL = MONETIZATION_CONFIG.contactEmail || 'contact@mydriveledger.com';
const DEFAULT_LEGAL_EMAIL = MONETIZATION_CONFIG.legalEmail || 'legal@mydriveledger.com';

const TOPIC_OPTIONS = [
  { value: 'general', label: 'General Feedback or Suggestion' },
  { value: 'vehicle-correction', label: 'Vehicle Catalog / Spec Correction' },
  { value: 'obd-calibration', label: 'OBD-II Dossier Calibration' },
  { value: 'editorial', label: 'Editorial or Guide Question' },
  { value: 'legal', label: 'Data Privacy / GDPR / CCPA Inquiry' },
  { value: 'advertising', label: 'Advertising & Commercial Inquiries' },
];

export default function ContactPage({ onNavigateTab, onOpenLegalModal }) {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    topic: 'general',
    vehicleDetails: '',
    message: '',
  });

  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [copiedInquiry, setCopiedInquiry] = useState(false);
  const [copiedEmailKey, setCopiedEmailKey] = useState(null);

  const validateField = (name, value) => {
    switch (name) {
      case 'name':
        if (!value || value.trim().length < 2) {
          return 'Please enter your name (at least 2 characters).';
        }
        return null;
      case 'email':
        if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
          return 'Please enter a valid reply-to email address.';
        }
        return null;
      case 'message':
        if (!value || value.trim().length < 10) {
          return 'Please provide a brief description (at least 10 characters).';
        }
        return null;
      default:
        return null;
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (touched[name]) {
      const err = validateField(name, value);
      setErrors((prev) => ({ ...prev, [name]: err }));
    }
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    const err = validateField(name, value);
    setErrors((prev) => ({ ...prev, [name]: err }));
  };

  const targetMailbox =
    formData.topic === 'legal' ? DEFAULT_LEGAL_EMAIL : DEFAULT_CONTACT_EMAIL;

  const topicLabel =
    TOPIC_OPTIONS.find((t) => t.value === formData.topic)?.label || 'General Inquiry';

  const formattedMessageText = [
    `To: ${targetMailbox}`,
    `Subject: [DriveLedger: ${topicLabel}] from ${formData.name || 'Visitor'}`,
    `Reply-To: ${formData.email || 'Not provided'}`,
    formData.vehicleDetails ? `Vehicle / Engine: ${formData.vehicleDetails}` : null,
    '',
    formData.message || '',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const mailtoHref = `mailto:${targetMailbox}?subject=${encodeURIComponent(
    `[DriveLedger: ${topicLabel}] from ${formData.name || 'Visitor'}`
  )}&body=${encodeURIComponent(
    [
      `Name: ${formData.name}`,
      `Reply Email: ${formData.email}`,
      `Topic: ${topicLabel}`,
      formData.vehicleDetails ? `Vehicle / Engine: ${formData.vehicleDetails}` : null,
      '',
      formData.message,
    ]
      .filter(Boolean)
      .join('\n')
  )}`;

  const validateAll = () => {
    const newErrors = {};
    ['name', 'email', 'message'].forEach((field) => {
      const err = validateField(field, formData[field]);
      if (err) newErrors[field] = err;
    });
    setTouched({ name: true, email: true, message: true });
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateAll()) return;
    if (typeof window !== 'undefined') {
      window.location.href = mailtoHref;
    }
  };

  const copyTextToClipboard = async (text) => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(text);
      } else if (typeof document !== 'undefined') {
        const input = document.createElement('textarea');
        input.value = text;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.focus();
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
    } catch {
      // Safe fallback
    }
  };

  const handleCopyFormattedInquiry = async () => {
    if (!validateAll()) return;
    await copyTextToClipboard(formattedMessageText);
    setCopiedInquiry(true);
    setTimeout(() => setCopiedInquiry(false), 2500);
  };

  const handleCopyAddress = async (key, emailAddr) => {
    await copyTextToClipboard(emailAddr);
    setCopiedEmailKey(key);
    setTimeout(() => setCopiedEmailKey(null), 2000);
  };

  const handleReset = () => {
    setFormData({
      name: '',
      email: '',
      topic: 'general',
      vehicleDetails: '',
      message: '',
    });
    setErrors({});
    setTouched({});
    setCopiedInquiry(false);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 text-ink dark:text-zinc-100">
      <PageHeader
        title="Contact DriveLedger"
        subtitle="Have a question about our 5-year TCO depreciation models, spotted a vehicle catalog or OBD-II labor-hour correction, or have a GDPR/CCPA privacy request? Email our editorial and engineering desk directly."
        className="mb-0"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        {/* Direct Email Composer (7 cols) */}
        <div className="lg:col-span-7">
          <form
            onSubmit={handleSubmit}
            noValidate
            className="bg-surface dark:bg-[#121215] rounded-2xl p-6 sm:p-8 border border-border/80 dark:border-zinc-800/90 shadow-card dark:shadow-none space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 dark:border-zinc-800 pb-4">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-ink dark:text-zinc-100">
                  Compose Direct Email Inquiry
                </h2>
                <p className="text-xs text-muted dark:text-zinc-400 mt-0.5">
                  DriveLedger operates as a static privacy-first platform without server-side tracking forms. Fill out the fields below to launch your email client pre-addressed to <span className="font-mono font-semibold text-ink dark:text-zinc-200">{targetMailbox}</span>, or copy the formatted message for webmail.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="contact-name" className="block text-xs font-semibold text-ink dark:text-zinc-200">
                  Your Name <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <input
                  id="contact-name"
                  name="name"
                  type="text"
                  value={formData.name}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder="Alex Mercer"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-subtle dark:bg-zinc-900 border border-border dark:border-zinc-700 text-sm text-ink dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                {errors.name && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                    <span>{errors.name}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-email" className="block text-xs font-semibold text-ink dark:text-zinc-200">
                  Reply-To Email <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <input
                  id="contact-email"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-subtle dark:bg-zinc-900 border border-border dark:border-zinc-700 text-sm text-ink dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                {errors.email && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                    <span>{errors.email}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="contact-topic" className="block text-xs font-semibold text-ink dark:text-zinc-200">
                  Inquiry Topic
                </label>
                <select
                  id="contact-topic"
                  name="topic"
                  value={formData.topic}
                  onChange={handleChange}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-subtle dark:bg-zinc-900 border border-border dark:border-zinc-700 text-sm text-ink dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {TOPIC_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-vehicle" className="block text-xs font-semibold text-ink dark:text-zinc-200">
                  Vehicle / Engine Code (Optional)
                </label>
                <input
                  id="contact-vehicle"
                  name="vehicleDetails"
                  type="text"
                  value={formData.vehicleDetails}
                  onChange={handleChange}
                  placeholder="e.g. 2021 VW Golf 2.0 TDI EA288"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-subtle dark:bg-zinc-900 border border-border dark:border-zinc-700 text-sm text-ink dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="contact-message" className="block text-xs font-semibold text-ink dark:text-zinc-200">
                Message Details <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <textarea
                id="contact-message"
                name="message"
                rows={5}
                value={formData.message}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="Describe your question, specification correction, or privacy inquiry..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle dark:bg-zinc-900 border border-border dark:border-zinc-700 text-sm text-ink dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-y"
              />
              {errors.message && (
                <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                  <span>{errors.message}</span>
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <button
                type="submit"
                className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                <Mail aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>Send via Email App ({targetMailbox})</span>
                <ExternalLink aria-hidden="true" className="w-3.5 h-3.5 shrink-0 opacity-80" />
              </button>

              <button
                type="button"
                onClick={handleCopyFormattedInquiry}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  copiedInquiry
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-surface-subtle dark:bg-zinc-900 hover:bg-canvas dark:hover:bg-zinc-800 border-border dark:border-zinc-700 text-ink dark:text-zinc-200'
                }`}
              >
                {copiedInquiry ? (
                  <>
                    <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
                    <span>Inquiry Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy aria-hidden="true" className="w-4 h-4" />
                    <span>Copy Formatted Inquiry</span>
                  </>
                )}
              </button>

              {(formData.name || formData.email || formData.message) && (
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Clear form"
                  className="min-h-[44px] inline-flex items-center justify-center px-3 py-2.5 rounded-xl bg-surface-subtle dark:bg-zinc-900 hover:bg-canvas dark:hover:bg-zinc-800 border border-border dark:border-zinc-700 text-muted dark:text-zinc-400 text-xs font-medium transition-colors cursor-pointer"
                >
                  <RotateCcw aria-hidden="true" className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Direct Mailboxes & SLA Sidebar (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          <Card className="p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary-50 dark:bg-emerald-950/60 text-primary-600 dark:text-emerald-400">
                <MessageSquare aria-hidden="true" className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-ink dark:text-zinc-100">Direct Email Desks</h3>
                <p className="text-xs text-muted dark:text-zinc-400">Write directly from Gmail, Outlook, or Apple Mail</p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-surface-subtle dark:bg-zinc-900/70 border border-border/70 dark:border-zinc-800 space-y-1.5">
                <span className="block font-semibold text-ink dark:text-zinc-200">Editorial &amp; Engineering Desk</span>
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={`mailto:${MONETIZATION_CONFIG.contactEmail}`}
                    className="font-mono font-semibold text-primary-600 dark:text-emerald-400 hover:underline break-all"
                  >
                    {MONETIZATION_CONFIG.contactEmail}
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopyAddress('contact', MONETIZATION_CONFIG.contactEmail)}
                    className="px-2.5 py-1 rounded-lg bg-surface dark:bg-zinc-800 border border-border dark:border-zinc-700 text-[11px] font-semibold text-ink dark:text-zinc-200 hover:bg-canvas dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
                  >
                    {copiedEmailKey === 'contact' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] text-muted dark:text-zinc-400">
                  Calculator formulas, vehicle specifications, OBD-II flat-rate labor hours, and press inquiries.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-subtle dark:bg-zinc-900/70 border border-border/70 dark:border-zinc-800 space-y-1.5">
                <span className="block font-semibold text-ink dark:text-zinc-200">Legal, GDPR &amp; Privacy Desk</span>
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={`mailto:${MONETIZATION_CONFIG.legalEmail}`}
                    className="font-mono font-semibold text-primary-600 dark:text-emerald-400 hover:underline break-all"
                  >
                    {MONETIZATION_CONFIG.legalEmail}
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopyAddress('legal', MONETIZATION_CONFIG.legalEmail)}
                    className="px-2.5 py-1 rounded-lg bg-surface dark:bg-zinc-800 border border-border dark:border-zinc-700 text-[11px] font-semibold text-ink dark:text-zinc-200 hover:bg-canvas dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
                  >
                    {copiedEmailKey === 'legal' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] text-muted dark:text-zinc-400">
                  GDPR / UK GDPR / CCPA privacy requests, Terms of Service, and nominative trademark inquiries.
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-6 space-y-3 text-xs text-body dark:text-zinc-300">
            <div className="flex items-center gap-2 font-bold text-ink dark:text-zinc-100 text-sm">
              <Clock aria-hidden="true" className="w-4 h-4 text-primary-600 dark:text-emerald-400 shrink-0" />
              <span>Response Targets &amp; Privacy</span>
            </div>
            <p className="leading-relaxed">
              Editorial and technical calibration emails are typically answered within <strong>24 to 48 business hours</strong>. Statutory data protection inquiries are acknowledged within 2 business days.
            </p>
            <div className="pt-2 border-t border-border/80 dark:border-zinc-800 flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => onOpenLegalModal && onOpenLegalModal('privacy')}
                className="inline-flex items-center gap-1 font-semibold text-primary-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <Shield aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Privacy Policy</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenLegalModal && onOpenLegalModal('terms')}
                className="inline-flex items-center gap-1 font-semibold text-primary-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <FileText aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Terms of Service</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab && onNavigateTab('methodology')}
                className="inline-flex items-center gap-1 font-semibold text-primary-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <HelpCircle aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Methodology</span>
              </button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
