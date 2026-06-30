'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { api } from '@/lib/api';

function AuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');

  useEffect(() => {
    async function handleCallback() {
      const code = searchParams.get('code');
      const errorParam = searchParams.get('error');
      const errorDescription = searchParams.get('error_description');
      const errorCodeParam = searchParams.get('error_code');
      // Newer Supabase email OTP format (replaces implicit hash flow)
      const tokenHash = searchParams.get('token_hash');
      const type = searchParams.get('type');
      // Some mobile browsers/email clients convert # fragments to query params
      const accessTokenParam = searchParams.get('access_token');
      const refreshTokenParam = searchParams.get('refresh_token');

      // Check query-string errors first
      if (errorParam) {
        setErrorCode(errorCodeParam || '');
        setError(errorDescription || 'Authentication failed. Please try again.');
        return;
      }

      // Check hash-fragment errors (Supabase sends #error=... on expired/invalid links)
      if (typeof window !== 'undefined' && window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.slice(1));
        const hashError = hashParams.get('error');
        if (hashError) {
          setErrorCode(hashParams.get('error_code') || '');
          setError(hashParams.get('error_description') || 'Authentication failed. Please try again.');
          return;
        }
      }

      let session = null;

      if (code) {
        // PKCE flow — OAuth providers
        const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          setError(exchangeError.message);
          return;
        }
        session = data.session;
      } else if (tokenHash && type) {
        // Newer Supabase email confirmation: ?token_hash=XXX&type=signup
        const { data, error: verifyError } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: type as 'signup' | 'recovery' | 'email' | 'email_change',
        });
        if (verifyError) { setError(verifyError.message); return; }
        session = data.session;
      } else if (accessTokenParam && refreshTokenParam) {
        // Fallback: mobile email clients that strip # and put tokens in query params
        const { data, error: sessErr } = await supabase.auth.setSession({ access_token: accessTokenParam, refresh_token: refreshTokenParam });
        if (sessErr) { setError(sessErr.message); return; }
        session = data.session;
      } else if (typeof window !== 'undefined' && window.location.hash) {
        // Implicit flow — Supabase email confirmation sends tokens as URL hash fragments
        const hashParams = new URLSearchParams(window.location.hash.slice(1));
        const access_token = hashParams.get('access_token');
        const refresh_token = hashParams.get('refresh_token');
        if (access_token && refresh_token) {
          const { data, error: sessErr } = await supabase.auth.setSession({ access_token, refresh_token });
          if (sessErr) { setError(sessErr.message); return; }
          session = data.session;
        } else {
          setError('Could not establish a session. Please try signing in again.');
          return;
        }
      } else {
        setError('Could not establish a session. Please try signing in again.');
        return;
      }

      if (!session) {
        setError('Could not establish a session. Please try signing in again.');
        return;
      }

      // Store tokens using the same keys as the backend auth flow
      const remember = localStorage.getItem('lokeet_remember') === 'true';
      const store = remember ? localStorage : sessionStorage;
      localStorage.setItem('lokeet_remember', 'true'); // OAuth = always persist
      store.setItem('lokeet_session', session.access_token);
      if (session.refresh_token) store.setItem('lokeet_refresh', session.refresh_token);

      // Store basic user info
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        store.setItem('lokeet_user', JSON.stringify({
          id: user.id,
          email: user.email,
          display_name: user.user_metadata?.full_name || user.user_metadata?.display_name || '',
          username: user.user_metadata?.username || '',
        }));
      }

      // Check backend profile to decide new vs. returning user
      const profile = await api.getProfile();
      if (profile?.display_name) {
        router.push('/dashboard');
      } else {
        router.push('/onboarding');
      }
    }

    handleCallback();
  }, [router, searchParams]);

  if (error) {
    const isExpired = errorCode === 'otp_expired';
    return (
      <div className="relative min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5] flex items-center justify-center p-4">
        <div className="bg-white border-2 border-black rounded-3xl shadow-lg p-8 w-full max-w-md text-center">
          <Link href="/" className="text-4xl font-bold">Lokeet</Link>
          {isExpired ? (
            <>
              <div className="mt-6 w-12 h-12 rounded-full bg-amber-50 border-2 border-amber-200 flex items-center justify-center mx-auto">
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-500">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
              </div>
              <h2 className="text-lg font-bold mt-4">Confirmation link expired</h2>
              <p className="text-gray-500 mt-2 text-sm">Email confirmation links expire after a short time. Please sign up again to receive a fresh link.</p>
              <Link href="/signup" className="mt-6 inline-block w-full bg-gray-900 text-white font-semibold py-3 rounded-lg hover:bg-gray-700 transition-colors">
                Back to Sign Up
              </Link>
              <Link href="/login" className="mt-3 inline-block text-sm text-gray-500 hover:underline">
                Already confirmed? Sign in
              </Link>
            </>
          ) : (
            <>
              <p className="text-red-600 mt-6 text-sm">{error}</p>
              <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-gray-900 hover:underline">
                Back to Login
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5] flex items-center justify-center p-4">
      <div className="bg-white border-2 border-black rounded-3xl shadow-lg p-8 w-full max-w-md text-center">
        <Link href="/" className="text-4xl font-bold">Lokeet</Link>
        <p className="text-gray-500 mt-4 text-sm">Signing you in&hellip;</p>
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={
      <div className="relative min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5] flex items-center justify-center p-4">
        <div className="bg-white border-2 border-black rounded-3xl shadow-lg p-8 w-full max-w-md text-center">
          <Link href="/" className="text-4xl font-bold">Lokeet</Link>
          <p className="text-gray-500 mt-4 text-sm">Loading&hellip;</p>
        </div>
      </div>
    }>
      <AuthCallbackContent />
    </Suspense>
  );
}
