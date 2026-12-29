'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { button, card, input, page } from '@/lib/styles';

type Status = 'loading' | 'ready' | 'invalid' | 'done';

const SUBTITLES: Record<Status, string> = {
  loading: 'Loading\u2026',
  ready: 'Choose a new password',
  invalid: 'Reset link expired',
  done: 'Password updated',
};

export default function ResetPasswordPage() {
  const accessToken = useRef('');
  const [status, setStatus] = useState<Status>('loading');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const rules = [
    { label: 'Min. 6 characters', met: password.length >= 6 },
    { label: 'Uppercase letter', met: /[A-Z]/.test(password) },
    { label: 'Lowercase letter', met: /[a-z]/.test(password) },
    { label: 'Number', met: /[0-9]/.test(password) },
  ];

  // Supabase redirects here with #access_token=...&type=recovery, or
  // #error=... when the link is expired or already used.
  useEffect(() => {
    function readLink() {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const token = params.get('access_token');
      if (token && params.get('type') === 'recovery') {
        accessToken.current = token;
        // Keep the token out of the address bar and browser history
        window.history.replaceState(null, '', window.location.pathname);
      }
      setStatus(accessToken.current ? 'ready' : 'invalid');
    }
    readLink();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!rules.every((rule) => rule.met)) {
      setError('Password does not meet the requirements');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      const result = await api.resetPassword(accessToken.current, password);
      if (result.success) {
        setStatus('done');
      } else {
        setError(result.error || "We couldn't update your password. Please try again later.");
      }
    } catch {
      setError("We couldn't reach Lokeet. Please check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={page.centeredAuth}>
      <div className={`${card.base} w-full max-w-md`}>
        <div className="text-center mb-8">
          <Link href="/" className="text-4xl font-bold">Lokeet</Link>
          <p className="text-gray-600 mt-2">{SUBTITLES[status]}</p>
        </div>

        {status === 'invalid' && (
          <div className="text-center">
            <p className="text-gray-600 text-sm mb-8">
              This link has expired or was already used. Request a new one to set your password.
            </p>
            <Link href="/forgot-password" className={`inline-block ${button.primaryFull}`}>Get a New Link</Link>
          </div>
        )}

        {status === 'done' && (
          <div className="text-center">
            <p className="text-gray-600 text-sm mb-8">You can now log in with your new password.</p>
            <Link href="/login" className={`inline-block ${button.primaryFull}`}>Go to Login</Link>
          </div>
        )}

        {status === 'ready' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="password" className="block text-sm font-medium mb-1">New Password</label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={input.withIcon}
                  required
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                    <circle cx="12" cy="12" r="3"/>
                    {showPassword && <line x1="1" y1="1" x2="23" y2="23"/>}
                  </svg>
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1">
                {rules.map(({ label, met }) => (
                  <span key={label} className={`text-xs ${met ? 'text-green-600' : 'text-gray-400'}`}>
                    {met ? '\u2713' : '\u25CB'} {label}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium mb-1">Confirm New Password</label>
              <input
                id="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={input.base}
                required
              />
            </div>

            {error && (
              <div className="bg-red-50 text-red-600 px-4 py-3 rounded-lg text-sm">
                {error}{' '}
                {error.includes('reset link') && (
                  <Link href="/forgot-password" className="font-semibold underline">Get a new link</Link>
                )}
              </div>
            )}

            <button type="submit" disabled={loading} className={button.primaryFull}>
              {loading ? 'Saving...' : 'Save New Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
