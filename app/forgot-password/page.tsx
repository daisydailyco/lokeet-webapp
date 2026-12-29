'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { button, card, input, page } from '@/lib/styles';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await api.requestPasswordReset(email.trim());
      if (result.success) {
        setSent(true);
      } else {
        setError(result.error || "We couldn't send the reset email. Please try again later.");
      }
    } catch {
      setError("We couldn't reach Lokeet. Please check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={page.centeredAuth}>
      <Link href="/login" aria-label="Back to login" className="absolute top-6 left-6 flex items-center justify-center hover:opacity-60 transition-opacity">
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5M12 5l-7 7 7 7"/>
        </svg>
      </Link>
      <div className={`${card.base} w-full max-w-md`}>
        <div className="text-center mb-8">
          <Link href="/" className="text-4xl font-bold">Lokeet</Link>
          <p className="text-gray-600 mt-2">{sent ? 'Check your inbox' : 'Reset your password'}</p>
        </div>

        {sent ? (
          <div className="text-center">
            <p className="text-gray-600 text-sm mb-8">
              If <strong>{email.trim()}</strong> has a Lokeet account, you&apos;ll receive a link to reset your password.
              It can take a few minutes to arrive, if you don&apos;t see it check your spam folder.
            </p>
            <Link href="/login" className={`inline-block ${button.primaryFull}`}>Back to Login</Link>
            <button
              type="button"
              onClick={() => setSent(false)}
              className="mt-4 text-sm text-gray-500 hover:text-gray-700 underline"
            >
              Use a different email
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm text-gray-700">
              Enter the email you signed up with and we&apos;ll send you a link to set a new password.
            </p>
            <div>
              <label htmlFor="email" className="block text-sm font-medium mb-1">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={input.base}
                placeholder="your@email.com"
                required
              />
            </div>

            {error && (
              <div className="bg-red-50 text-red-600 px-4 py-3 rounded-lg text-sm">{error}</div>
            )}

            <button type="submit" disabled={loading} className={button.primaryFull}>
              {loading ? 'Sending...' : 'Send Reset Link'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
