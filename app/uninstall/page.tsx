'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

const REASONS = [
  "The extension didn't work as expected (bugs or glitches)",
  "The website/dashboard didn't work as expected (bugs or glitches)",
  "The extension didn't accurately capture details from my saves",
  'I received too many notifications',
  'The experience was too complicated or confusing to set up',
  'I had privacy, trust, or data sharing concerns',
  'I found another app or tool I like better',
  'Other',
];

export default function UninstallPage() {
  const [selected, setSelected] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit() {
    if (!selected) return;
    setSubmitting(true);
    await api.submitUninstallFeedback(selected, selected === 'Other' ? details.trim() : undefined);
    setSubmitting(false);
    setSubmitted(true);
  }

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5] flex items-center justify-center p-4">
      <div className="bg-white border-2 border-black rounded-3xl shadow-lg p-8 w-full max-w-lg">
        <div className="text-center mb-6">
          <Link href="/" className="text-4xl font-bold">Lokeet</Link>
          <h1 className="text-2xl font-bold text-gray-900 mt-3">Sorry to see you go</h1>
          <p className="text-gray-500 text-sm mt-1">
            {submitted
              ? 'Thanks — your feedback helps us do better.'
              : 'We really value your opinion on how we can do a better job.'}
          </p>
        </div>

        {!submitted && (
          <>
            <div className="space-y-3 mb-6">
              {REASONS.map(reason => {
                const isSelected = selected === reason;
                return (
                  <button
                    key={reason}
                    onClick={() => setSelected(reason)}
                    className={`w-full text-left px-4 py-3 rounded-xl border-2 transition-colors duration-150 flex items-center gap-3 ${
                      isSelected ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                      isSelected ? 'border-gray-900' : 'border-gray-300'
                    }`}>
                      {isSelected && <div className="w-2.5 h-2.5 rounded-full bg-gray-900" />}
                    </div>
                    <p className="font-medium text-gray-900 text-sm">{reason}</p>
                  </button>
                );
              })}
            </div>

            {selected === 'Other' && (
              <textarea
                value={details}
                onChange={e => setDetails(e.target.value)}
                placeholder="Tell us more..."
                rows={3}
                className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-[#42a746] focus:border-transparent mb-6 resize-none"
              />
            )}

            <button
              onClick={handleSubmit}
              disabled={!selected || submitting}
              className="w-full bg-white text-gray-900 font-semibold py-3 rounded-lg shadow-lg hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit'}
            </button>

            <a
              href="https://chromewebstore.google.com/search/Lokeet"
              target="_blank"
              rel="noopener noreferrer"
              className="block text-center mt-4 text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              Reinstall the extension
            </a>
          </>
        )}
      </div>
    </div>
  );
}
