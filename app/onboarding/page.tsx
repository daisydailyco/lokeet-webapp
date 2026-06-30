'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/api';

const USE_CASES = [
  {
    id: 'saving',
    label: "I keep losing spots I save on Instagram and TikTok",
    description: "They disappear into saved folders, and I never go back to them.",
    badge: "Chrome Extension — save in one click",
    iconBg: '#ccfbf1', iconColor: '#0d9488',
    icon: <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>,
    badgeBg: '#ccfbf1', badgeColor: '#0d9488',
  },
  {
    id: 'local_guide',
    label: "People ask me what I'm doing this weekend",
    description: "I want one place to send them instead of retyping every time.",
    badge: "Shareable lists — one link to your picks",
    iconBg: '#fef3c7', iconColor: '#b45309',
    icon: <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
    badgeBg: '#fef3c7', badgeColor: '#b45309',
  },
  {
    id: 'creator',
    label: "I want my audience to find my recommendations",
    description: "My followers always ask what I recommend.",
    badge: "Public profile — your local guide, live",
    iconBg: '#dbeafe', iconColor: '#1d4ed8',
    icon: <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>,
    badgeBg: '#dbeafe', badgeColor: '#1d4ed8',
  },
];

const TOTAL_STEPS = 3;

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [selectedUseCases, setSelectedUseCases] = useState<string[]>([]);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!api.isAuthenticated()) {
      router.push('/login');
      return;
    }
    const user = api.getCurrentUser();
    if (user?.display_name) setDisplayName(user.display_name);
    if (user?.username) setUsername(user.username);
    // Restore partial progress so "Finish Set Up" resumes where they left off
    const savedStep = localStorage.getItem('lokeet_onboarding_step');
    const savedUseCases = localStorage.getItem('lokeet_use_cases');
    if (savedStep) setStep(Number(savedStep));
    if (savedUseCases) {
      try { setSelectedUseCases(JSON.parse(savedUseCases)); } catch { /* ignore */ }
    }
  }, [router]);

  useEffect(() => {
    if (!username || username.length < 3) {
      setUsernameAvailable(null);
      return;
    }
    setCheckingUsername(true);
    const timer = setTimeout(async () => {
      const available = await api.checkUsernameAvailability(username);
      setUsernameAvailable(available);
      setCheckingUsername(false);
    }, 500);
    return () => clearTimeout(timer);
  }, [username]);

  function toggleUseCase(id: string) {
    setSelectedUseCases(prev =>
      prev.includes(id) ? prev.filter(u => u !== id) : [...prev, id]
    );
  }

  async function handleProfileSave() {
    if (!displayName.trim()) {
      setError('Please enter your display name.');
      return;
    }
    if (username.length > 0 && username.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (username.length >= 3 && usernameAvailable === false) {
      setError('That username is already taken.');
      return;
    }
    setSaving(true);
    setError('');
    const updates: Record<string, string> = { display_name: displayName.trim() };
    if (username.trim()) updates.username = username.trim();
    const result = await api.updateProfile(updates);
    setSaving(false);
    if (result.success !== false) {
      setStep(3);
    } else {
      setError(result.error || 'Failed to save profile. Please try again.');
    }
  }

  function handleFinish() {
    localStorage.setItem('lokeet_onboarding_complete', 'true');
    localStorage.setItem('lokeet_use_cases', JSON.stringify(selectedUseCases));
    localStorage.removeItem('lokeet_onboarding_step');
    router.push('/dashboard');
  }

  const progressWidth = `${(step / TOTAL_STEPS) * 100}%`;

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5] flex items-center justify-center p-4">
      <div className="bg-white border-2 border-black rounded-3xl shadow-lg p-8 w-full max-w-lg">

        <div className="text-center mb-6">
          <Link href="/" className="text-4xl font-bold">Lokeet</Link>
          <p className="text-gray-600 mt-1">Let&apos;s set up your account</p>
        </div>

        <div className="mb-8">
          <div className="flex justify-between text-xs text-gray-400 mb-1">
            <span>Step {step} of {TOTAL_STEPS}</span>
            <span>{Math.round((step / TOTAL_STEPS) * 100)}% complete</span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-2">
            <div
              className="bg-gray-900 h-2 rounded-full transition-all duration-500"
              style={{ width: progressWidth }}
            />
          </div>
        </div>

        {step === 1 && (
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-1">What brought you here?</h2>
            <p className="text-gray-500 text-sm mb-6">Select all that apply, we&apos;ll help set up your account.</p>
            <div className="space-y-3 mb-8">
              {USE_CASES.map(uc => {
                const selected = selectedUseCases.includes(uc.id);
                return (
                  <button
                    key={uc.id}
                    onClick={() => toggleUseCase(uc.id)}
                    className={`w-full text-left px-4 py-4 rounded-xl border-2 transition-colors duration-150 ${
                      selected ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-gray-900 text-sm leading-snug">{uc.label}</p>
                        <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{uc.description}</p>
                        <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ backgroundColor: uc.badgeBg, color: uc.badgeColor }}>
                          {uc.badge}
                        </span>
                      </div>
                      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 mt-0.5 ${
                        selected ? 'border-gray-900 bg-gray-900' : 'border-gray-300'
                      }`}>
                        {selected && (
                          <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                            <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => {
                localStorage.setItem('lokeet_onboarding_step', '2');
                localStorage.setItem('lokeet_use_cases', JSON.stringify(selectedUseCases));
                setStep(2);
              }}
              className="w-full bg-white text-gray-900 font-semibold py-3 rounded-lg shadow-lg hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900"
            >
              {selectedUseCases.length === 0 ? 'Skip' : 'Next'}
            </button>
            <button
              onClick={() => router.push('/dashboard')}
              className="w-full mt-3 text-sm text-gray-400 hover:text-gray-600 transition-colors"
            >
              Skip for now, set up later
            </button>
          </div>
        )}

        {step === 2 && (
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-1">Set up your profile</h2>
            <p className="text-gray-500 text-sm mb-6">This is how others will find and recognize you on Lokeet.</p>
            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium mb-1">Display name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Username</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 font-medium select-none">@</span>
                  <input
                    type="text"
                    value={username}
                    onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    placeholder="yourhandle"
                    className="w-full pl-8 pr-4 py-3 border rounded-lg focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
                  />
                </div>
                {username.length >= 3 && (
                  <p className={`text-xs mt-1 ${
                    checkingUsername ? 'text-gray-400' :
                    usernameAvailable === true ? 'text-green-600' :
                    usernameAvailable === false ? 'text-red-500' : ''
                  }`}>
                    {checkingUsername
                      ? 'Checking availability...'
                      : usernameAvailable === true
                        ? `lokeet.io/${username} is available`
                        : usernameAvailable === false
                          ? 'That username is already taken'
                          : ''}
                  </p>
                )}
                {username.length > 0 && username.length < 3 && (
                  <p className="text-xs mt-1 text-gray-400">Username must be at least 3 characters</p>
                )}
                {username.length === 0 && (
                  <p className="text-xs mt-1 text-gray-400">Your public profile will be at lokeet.io/yourhandle</p>
                )}
              </div>
            </div>
            {error && (
              <div className="bg-red-50 text-red-600 px-4 py-3 rounded-lg text-sm mb-4">{error}</div>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => { setError(''); setStep(1); }}
                className="flex-1 py-3 rounded-lg border-2 border-gray-200 text-gray-600 font-semibold hover:border-gray-300 transition-colors"
              >
                Back
              </button>
              <button
                onClick={handleProfileSave}
                disabled={saving || !displayName.trim() || (username.length >= 3 && usernameAvailable === false) || checkingUsername}
                className="flex-1 bg-white text-gray-900 font-semibold py-3 rounded-lg shadow-lg hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Next'}
              </button>
            </div>
            <button
              onClick={() => router.push('/dashboard')}
              className="w-full mt-3 text-sm text-gray-400 hover:text-gray-600 transition-colors"
            >
              Skip for now, set up later
            </button>
          </div>
        )}

        {step === 3 && (
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-1">You&apos;re all set!</h2>
            <p className="text-gray-500 text-sm mb-6">Here&apos;s how to save your first spot on Lokeet.</p>
            <div className="space-y-4 mb-8">
              <div className="border-2 border-gray-100 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-full bg-gray-900 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">1</div>
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">Install the Chrome Extension</p>
                    <p className="text-xs text-gray-500 mt-0.5">Search &ldquo;Lokeet: Save &amp; Share&rdquo; in the Chrome Web Store and add it to your browser.</p>
                    <a
                      href="https://chromewebstore.google.com/search/Lokeet"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block mt-2 text-xs font-semibold text-[#42a746] hover:underline"
                    >
                      Open Chrome Web Store &rarr;
                    </a>
                  </div>
                </div>
              </div>
              <div className="border-2 border-gray-100 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-full bg-gray-900 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">2</div>
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">Browse Instagram or TikTok</p>
                    <p className="text-xs text-gray-500 mt-0.5">When you see a spot, event, or place you love, click the Lokeet extension icon to save it instantly.</p>
                  </div>
                </div>
              </div>
              <div className="border-2 border-gray-100 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-full bg-gray-900 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">3</div>
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">View &amp; share your list</p>
                    <p className="text-xs text-gray-500 mt-0.5">All your saves appear in your dashboard. Share your public profile with friends.</p>
                  </div>
                </div>
              </div>
            </div>
            <button
              onClick={handleFinish}
              className="w-full bg-white text-gray-900 font-semibold py-3 rounded-lg shadow-lg hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900"
            >
              Go to my dashboard
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
