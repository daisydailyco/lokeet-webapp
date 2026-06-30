'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams } from 'next/navigation';
import { api, User, Save, PortalEvent } from '@/lib/api';
import Link from 'next/link';
import { MapView } from '@/components/ui/map-view';

function formatDate(dateStr: string) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export default function ProfilePage() {
  const params = useParams();
  const username = (params.username as string)?.replace('@', '');

  const [profile, setProfile] = useState<User | null>(null);
  const [saves, setSaves] = useState<Save[]>([]);
  const [portalEvents, setPortalEvents] = useState<PortalEvent[]>([]);
  const [isOwnProfile, setIsOwnProfile] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'saves' | 'categories' | 'events'>('saves');
  const [viewMode, setViewMode] = useState<'list' | 'calendar' | 'map'>('list');
  const [calMonth, setCalMonth] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const loadProfile = useCallback(async () => {
    let ownProfile = false;
    let loadedProfile: User | null = null;

    if (api.isAuthenticated()) {
      // Fetch live profile so we reliably detect own page even if cached data is stale
      const myProfile = await api.getProfile();
      if (myProfile?.username === username) {
        ownProfile = true;
        loadedProfile = myProfile;
      } else {
        loadedProfile = await api.getPublicProfile(username);
      }
    } else {
      loadedProfile = await api.getPublicProfile(username);
    }

    if (loadedProfile) setProfile(loadedProfile);

    if (ownProfile) {
      setIsOwnProfile(true);
      const userSaves = await api.getSaves();
      setSaves(userSaves);
    }

    // Fetch public events (visible to everyone)
    try {
      const eventsData = await api.getPublicPortalEvents(username);
      setPortalEvents(eventsData);
    } catch {
      setPortalEvents([]);
    }

    setLoading(false);
  }, [username]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  async function handleSaveProfile(updates: Partial<User>) {
    const result = await api.updateProfile(updates);
    if (result.success) {
      setProfile(result.user);
      setIsEditing(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-2xl">Loading profile...</div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-3xl font-bold mb-4">Profile Not Found</h1>
          <p className="text-gray-600 mb-6">User @{username} doesn&apos;t exist</p>
          <Link href="/" className="text-blue-600 hover:underline">
            Go Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5]">
      {/* Header */}
      <header className="bg-white border-b">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex flex-col sm:flex-row sm:items-center sm:gap-3">
              <span className="text-2xl font-bold">{profile.display_name || username}</span>
              <span className="text-xs sm:text-sm text-gray-400 font-medium">
                @{username} on <Link href="/" className="hover:text-gray-600 transition-colors">Lokeet</Link>
              </span>
            </div>
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen(p => !p)}
                className="w-10 h-10 border-2 border-gray-900 rounded-lg flex items-center justify-center hover:bg-gray-50 transition-colors"
                aria-label="Menu"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
              </button>
              {menuOpen && (
                <div className="absolute top-full right-0 mt-2 bg-white border border-gray-200 rounded-xl shadow-lg min-w-[220px] z-50">
                  <Link href="/signup" onClick={() => setMenuOpen(false)}
                    className="block px-4 py-3 text-sm font-medium text-gray-900 hover:text-[#42a746] border-b border-gray-100 transition-colors">
                    Create Your Own List
                  </Link>
                  <Link href="/" onClick={() => setMenuOpen(false)}
                    className="block px-4 py-3 text-sm font-medium text-gray-900 hover:text-[#42a746] transition-colors">
                    Learn More
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Profile Header */}
      <div className="bg-white border-b">
        <div className="container mx-auto px-4 py-8">
          <div className="flex items-start gap-8">
            {/* Profile Picture Placeholder */}
            <div
              className="w-32 h-32 rounded-full flex items-center justify-center text-white text-4xl font-bold flex-shrink-0"
              style={{ backgroundColor: profile.avatar_color || '#000000' }}
            >
              {profile.display_name?.[0] || username[0].toUpperCase()}
            </div>

            {/* Profile Info */}
            <div className="flex-1">
              <div className="flex items-start gap-4 mb-4">
                <div className="flex-1 min-w-0">
                  <h1 className="text-3xl font-bold">{profile.display_name || username}</h1>
                  {profile.display_name && (
                    <p className="text-base text-gray-500 mt-0.5 sm:hidden">@{username}</p>
                  )}
                  {profile.display_name && (
                    <span className="hidden sm:inline text-base text-gray-500 ml-2">@{username}</span>
                  )}
                </div>
                {isOwnProfile && (
                  <button
                    onClick={() => setIsEditing(!isEditing)}
                    className="px-4 py-2 border rounded-lg hover:bg-gray-50 flex-shrink-0"
                  >
                    {isEditing ? 'Cancel' : 'Edit Profile'}
                  </button>
                )}
              </div>

              {isEditing ? (
                <ProfileEditForm
                  profile={profile}
                  onSave={handleSaveProfile}
                  onCancel={() => setIsEditing(false)}
                />
              ) : (
                <>

                  {profile.zip_code && (
                    <p className="text-gray-600 mb-2">📍 {profile.zip_code}</p>
                  )}

                  {profile.collections && profile.collections.length > 0 && (
                    <div className="flex gap-2 flex-wrap mt-4">
                      {profile.collections.map((col, i) => (
                        <span
                          key={i}
                          className="px-3 py-1 rounded-full text-sm"
                          style={{ backgroundColor: col.color || '#e5e7eb' }}
                        >
                          {col.name}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}

              <div className="flex gap-8 mt-6 text-center">
                <div>
                  <div className="text-2xl font-bold">{saves.length}</div>
                  <div className="text-gray-600 text-sm">Saves</div>
                </div>
                <div>
                  <div className="text-2xl font-bold">
                    {new Set(saves.map(s => s.category).filter(Boolean)).size}
                  </div>
                  <div className="text-gray-600 text-sm">Categories</div>
                </div>
                <div>
                  <div className="text-2xl font-bold">{portalEvents.length}</div>
                  <div className="text-gray-600 text-sm">Events</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs + view toggle */}
      <div className="border-b bg-white">
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-between">
            <div className="flex">
              {(['saves', 'categories', 'events'] as const).map(tab => (
                <button key={tab} onClick={() => setActiveTab(tab)}
                  className={`py-4 pr-6 text-sm font-semibold border-b-2 transition-colors ${activeTab === tab ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-400 hover:text-gray-700'}`}>
                  {tab.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button title="List view" onClick={() => setViewMode('list')} className={`p-1.5 rounded transition-colors ${viewMode === 'list' ? 'text-gray-900 bg-gray-100' : 'text-gray-400 hover:text-gray-700'}`}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
              </button>
              <button title="Calendar view" onClick={() => setViewMode('calendar')} className={`p-1.5 rounded transition-colors ${viewMode === 'calendar' ? 'text-gray-900 bg-gray-100' : 'text-gray-400 hover:text-gray-700'}`}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              </button>
              <button title="Map view" onClick={() => setViewMode('map')} className={`p-1.5 rounded transition-colors ${viewMode === 'map' ? 'text-gray-900 bg-gray-100' : 'text-gray-400 hover:text-gray-700'}`}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <main className="container mx-auto px-4 py-8">

        {/* ── Saves tab ── */}
        {activeTab === 'saves' && (
          saves.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-xl text-gray-500">No saves yet</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {saves.map(save => (
                <div key={save.id} className="bg-white rounded-lg shadow overflow-hidden hover:shadow-lg transition">
                  {save.images.length > 0 && (
                    <img src={save.images[0]} alt="" className="w-full h-48 object-cover" />
                  )}
                  <div className="p-4">
                    {save.category && (
                      <span className="bg-gray-100 text-gray-600 text-xs px-2 py-1 rounded-full border border-gray-200">
                        {save.category}
                      </span>
                    )}
                    <h3 className="font-semibold mt-2 mb-1">
                      {save.event_name || save.venue_name || 'Saved Post'}
                    </h3>
                    <p className="text-sm text-gray-600 line-clamp-2">{save.content}</p>
                    <div className="mt-3 flex items-center justify-between text-sm">
                      <span className="text-gray-500">@{save.author}</span>
                      <a href={save.url} target="_blank" rel="noopener noreferrer" className="text-gray-900 font-medium hover:underline">View</a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* ── Categories tab ── */}
        {activeTab === 'categories' && (() => {
          const grouped: Record<string, Save[]> = {};
          saves.forEach(s => {
            const cat = s.category || 'Uncategorized';
            if (!grouped[cat]) grouped[cat] = [];
            grouped[cat].push(s);
          });
          const cats = Object.keys(grouped).sort();
          return cats.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-xl text-gray-500">No saves yet</p>
            </div>
          ) : (
            <div className="space-y-8">
              {cats.map(cat => (
                <div key={cat}>
                  <div className="flex items-center gap-3 mb-4">
                    <h3 className="text-lg font-bold">{cat}</h3>
                    <span className="text-sm text-gray-400">{grouped[cat].length} save{grouped[cat].length !== 1 ? 's' : ''}</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {grouped[cat].map(save => (
                      <div key={save.id} className="bg-white rounded-lg shadow overflow-hidden hover:shadow-lg transition">
                        {save.images.length > 0 && (
                          <img src={save.images[0]} alt="" className="w-full h-36 object-cover" />
                        )}
                        <div className="p-3">
                          <h4 className="font-semibold text-sm mb-1">{save.event_name || save.venue_name || 'Saved Post'}</h4>
                          <p className="text-xs text-gray-500 line-clamp-2">{save.content}</p>
                          <div className="mt-2 flex items-center justify-between text-xs">
                            <span className="text-gray-400">@{save.author}</span>
                            <a href={save.url} target="_blank" rel="noopener noreferrer" className="text-gray-900 font-medium hover:underline">View</a>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {/* ── Events tab ── */}
        {activeTab === 'events' && (
          <>
            {/* Calendar view */}
            {viewMode === 'calendar' && (() => {
              const cy = calMonth.getFullYear(), cm = calMonth.getMonth();
              const daysInMonth = new Date(cy, cm + 1, 0).getDate();
              const startDow = new Date(cy, cm, 1).getDay();
              const byDate: Record<string, PortalEvent[]> = {};
              portalEvents.forEach(e => { const d = e.date?.slice(0, 10); if (d) { byDate[d] = [...(byDate[d] || []), e]; } });
              const todayStr = new Date().toISOString().slice(0, 10);
              const monthLabel = calMonth.toLocaleString('default', { month: 'long', year: 'numeric' });
              return (
                <div className="bg-white rounded-lg shadow p-4 mb-4">
                  <div className="flex items-center justify-between mb-4">
                    <button onClick={() => setCalMonth(new Date(cy, cm - 1, 1))} className="p-1.5 rounded hover:bg-gray-100 transition-colors">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
                    </button>
                    <span className="font-semibold text-sm">{monthLabel}</span>
                    <button onClick={() => setCalMonth(new Date(cy, cm + 1, 1))} className="p-1.5 rounded hover:bg-gray-100 transition-colors">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6"/></svg>
                    </button>
                  </div>
                  <div className="grid grid-cols-7 text-center text-xs text-gray-400 mb-1">
                    {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <div key={d} className="py-1 font-medium">{d}</div>)}
                  </div>
                  <div className="grid grid-cols-7 gap-0.5">
                    {Array.from({ length: startDow }).map((_, i) => <div key={`e${i}`} />)}
                    {Array.from({ length: daysInMonth }).map((_, i) => {
                      const day = i + 1;
                      const k = `${cy}-${String(cm + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                      const items = byDate[k] || [];
                      const isToday = k === todayStr;
                      return (
                        <div key={day} className={`min-h-[3.5rem] p-1 rounded-lg ${isToday ? 'bg-gray-50' : ''}`}>
                          <div className={`text-xs mb-0.5 w-5 h-5 flex items-center justify-center mx-auto rounded-full ${isToday ? 'bg-gray-900 text-white font-bold' : 'text-gray-500'}`}>{day}</div>
                          {items.map((ev, idx) => (
                            <div key={idx} className="text-[10px] leading-tight bg-gray-100 text-gray-700 rounded px-0.5 py-0.5 truncate mb-0.5">{ev.name}</div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Map view */}
            {viewMode === 'map' && (
              <MapView
                pins={portalEvents.map(evt => ({
                  address: evt.address,
                  city: evt.city,
                  state: evt.state,
                  title: evt.name || 'Event',
                  subtitle: [evt.address, evt.city].filter(Boolean).join(', '),
                }))}
              />
            )}

            {/* List view */}
            {viewMode === 'list' && (
              portalEvents.length === 0 ? (
                <div className="text-center py-16">
                  <p className="text-xl text-gray-500">No events yet</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {portalEvents.map(evt => (
                    <div key={evt.id} className="bg-white rounded-lg shadow p-6">
                      <div className="flex items-start gap-2 mb-1">
                        <h3 className="text-lg font-semibold flex-1">{evt.name || 'Untitled'}</h3>
                        {evt.category && (
                          <span className="flex-shrink-0 mt-1 px-2 py-0.5 rounded-full text-xs border border-gray-200 text-gray-500">{evt.category}</span>
                        )}
                      </div>
                      {evt.date && (
                        <p className="text-sm text-gray-500 font-medium mb-2">{formatDate(evt.date)}</p>
                      )}
                      {evt.address && (
                        <p className="text-sm text-gray-500">{evt.address}{evt.city ? `, ${evt.city}` : ''}{evt.state ? `, ${evt.state}` : ''}</p>
                      )}
                      {(evt.tags || []).length > 0 && (
                        <div className="flex gap-2 flex-wrap mt-3">
                          {evt.tags!.map(tag => (
                            <span key={tag} className="px-2 py-0.5 text-xs rounded-full bg-gray-100 border border-gray-100 text-gray-500">{tag}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}
          </>
        )}

      </main>
    </div>
  );
}

function ProfileEditForm({
  profile,
  onSave,
  onCancel
}: {
  profile: User;
  onSave: (updates: Partial<User>) => Promise<void>;
  onCancel: () => void;
}) {
  const [formData, setFormData] = useState({
    display_name: profile.display_name || '',
    username: profile.username || '',
    zip_code: profile.zip_code || '',
    birthday: profile.birthday || '',
    email: profile.email
  });
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState(true);

  async function checkUsername(username: string) {
    if (username === profile.username) {
      setUsernameAvailable(true);
      return;
    }

    setCheckingUsername(true);
    const available = await api.checkUsernameAvailability(username);
    setUsernameAvailable(available);
    setCheckingUsername(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!usernameAvailable) return;
    await onSave(formData);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
      <div>
        <label className="block text-sm font-medium mb-1">Display Name</label>
        <input
          type="text"
          value={formData.display_name}
          onChange={(e) => setFormData({ ...formData, display_name: e.target.value })}
          className="w-full px-3 py-2 border rounded"
          placeholder="Your Name"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">Username</label>
        <div className="flex items-center gap-2">
          <span>@</span>
          <input
            type="text"
            value={formData.username}
            onChange={(e) => {
              const val = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '');
              setFormData({ ...formData, username: val });
              if (val) checkUsername(val);
            }}
            className="flex-1 px-3 py-2 border rounded"
            placeholder="username"
            required
          />
        </div>
        {checkingUsername && (
          <p className="text-sm text-gray-500 mt-1">Checking availability...</p>
        )}
        {!checkingUsername && !usernameAvailable && (
          <p className="text-sm text-red-600 mt-1">Username taken</p>
        )}
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">Zip Code</label>
        <input
          type="text"
          value={formData.zip_code}
          onChange={(e) => setFormData({ ...formData, zip_code: e.target.value })}
          className="w-full px-3 py-2 border rounded"
          placeholder="90210"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">Birthday</label>
        <input
          type="date"
          value={formData.birthday}
          onChange={(e) => setFormData({ ...formData, birthday: e.target.value })}
          className="w-full px-3 py-2 border rounded"
        />
      </div>

      <div className="flex gap-2 pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 px-4 py-2 border rounded hover:bg-gray-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!usernameAvailable}
          className="flex-1 px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:bg-gray-400"
        >
          Save
        </button>
      </div>
    </form>
  );
}
