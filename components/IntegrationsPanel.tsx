'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

function GoogleFormsIcon() {
  return (
    <div className="w-10 h-10 rounded-lg bg-[#673ab7] flex items-center justify-center flex-shrink-0">
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
        <polyline points="14 2 14 8 20 8"/>
        <line x1="9" y1="13" x2="15" y2="13"/>
        <line x1="9" y1="17" x2="15" y2="17"/>
        <line x1="9" y1="9" x2="10" y2="9"/>
      </svg>
    </div>
  );
}

export default function IntegrationsPanel({ onClose }: { onClose: () => void }) {
  const [googleConnected, setGoogleConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getIntegrationsStatus().then((status) => {
      setGoogleConnected(status.google);
      setLoading(false);
    });
  }, []);

  async function handleConnect() {
    setConnecting(true);
    setError('');
    const { auth_url } = await api.connectGoogleIntegration();
    if (auth_url) {
      window.location.href = auth_url;
    } else {
      setError('Could not start Google connection. Please try again.');
      setConnecting(false);
    }
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    const result = await api.disconnectGoogleIntegration();
    if (result.success) setGoogleConnected(false);
    setDisconnecting(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <div className="relative w-full max-w-sm bg-white h-full shadow-2xl flex flex-col overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
          <h2 className="text-lg font-bold">Integrations</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div className="flex-1 px-6 py-6">
          <p className="text-sm text-gray-500 mb-6">Connect external tools to sync with your Portal forms.</p>

          <div className="border border-gray-100 rounded-xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <GoogleFormsIcon />
              <div className="min-w-0">
                <p className="font-medium text-gray-900 text-sm">Google Forms</p>
                <p className="text-xs text-gray-500">
                  {googleConnected ? 'Connected — syncing responses' : 'Sync responses from your Google Forms'}
                </p>
              </div>
            </div>
            {loading ? (
              <div className="flex-shrink-0 w-20 h-8 rounded-lg bg-gray-100 animate-pulse" />
            ) : googleConnected ? (
              <button
                onClick={handleDisconnect}
                disabled={disconnecting}
                className="flex-shrink-0 text-sm font-medium px-3 py-1.5 rounded-lg border-2 border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                {disconnecting ? 'Disconnecting…' : 'Disconnect'}
              </button>
            ) : (
              <button
                onClick={handleConnect}
                disabled={connecting}
                className="flex-shrink-0 text-sm font-medium px-3 py-1.5 rounded-lg border-2 border-gray-900 text-gray-900 hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                {connecting ? 'Connecting…' : 'Connect'}
              </button>
            )}
          </div>
          {error && <p className="text-xs text-red-600 mt-2">{error}</p>}

          <p className="text-xs text-gray-400 mt-6 text-center">More integrations coming soon.</p>
        </div>
      </div>
    </div>
  );
}
