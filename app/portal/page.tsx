'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { api, User, PortalEvent, RsvpFormConfig } from '@/lib/api';
import ProfilePanel from '@/components/ProfilePanel';
import Link from 'next/link';
import { Pencil, Calendar, Mail } from 'lucide-react';
import { RadarAddressInput } from '@/components/ui/radar-address-input';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { MapView } from '@/components/ui/map-view';

// ─── Types ──────────────────────────────────────────────────────────────────

interface EventFormData {
  name: string;
  address: string;
  city: string;
  state?: string;
  date: string;
  end_date: string;
  recurring: 'none' | 'daily' | 'weekly' | 'monthly' | 'annually' | 'weekdays' | 'custom';
  recurInterval: number;
  recurFreq: 'day' | 'week' | 'month' | 'year';
  category: string;
  tags: string[];
}

// ─── Constants ───────────────────────────────────────────────────────────────

const STORAGE_KEY = (uid: string) => `lokeet_portal_events_${uid}`;
const CUSTOM_CATS_KEY = (uid: string) => `lokeet_portal_categories_${uid}`;
const CUSTOM_TAGS_KEY = (uid: string) => `lokeet_portal_tags_${uid}`;
const CUSTOM_CITIES_KEY = (uid: string) => `lokeet_portal_cities_${uid}`;
const DELETE_PREF_KEY = 'lokeet_skip_delete_confirm';

const CATEGORY_TAGS: Record<string, string[]> = {
  'Markets':    ['Artisan', 'Vintage', 'Food', 'Flea Market', 'Outdoor', 'Indoor', 'Free', 'Pop-Up'],
  'Networking': ['Professional', 'Industry', 'Casual', 'Speed Networking', 'Happy Hour'],
  'Meet Ups':   ['Social', 'Hobby', 'Community', 'Free', 'RSVP Required', 'Adults Only'],
  'Workshops':  ['Educational', 'Hands-On', 'Virtual', 'Beginner', 'Advanced', 'Creative'],
};


const isMobile = () => typeof window !== 'undefined' && window.innerWidth < 640;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatDate(dateStr: string): string | null {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T12:00:00');
  return isNaN(d.getTime()) ? null : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateRange(start: string, end?: string): string | null {
  if (!start) return null;
  if (!end || end === start) return formatDate(start);
  const fmt = (s: string) => {
    const d = new Date(s + 'T12:00:00');
    return isNaN(d.getTime()) ? null : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };
  const s = fmt(start);
  const e = fmt(end);
  return s && e ? `${s} – ${e}` : formatDate(start);
}

function recurringLabel(r: string, dateStr: string): string {
  if (!r || r === 'none') return '';
  if (r === 'daily') return 'Daily';
  if (r === 'weekly') {
    const day = dateStr ? new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long' }) : 'same day';
    return `Weekly on ${day}`;
  }
  if (r === 'monthly') return 'Monthly';
  if (r === 'annually') return 'Annually';
  if (r === 'weekdays') return 'Every weekday';
  return r;
}

// ─── Main page ───────────────────────────────────────────────────────────────

export default function Portal() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [showNavMenu, setShowNavMenu] = useState(false);
  const [navTransition, setNavTransition] = useState(false);
  useEffect(() => {
    setShowNavMenu(sessionStorage.getItem('lokeet_nav_open') === 'true');
    requestAnimationFrame(() => requestAnimationFrame(() => setNavTransition(true)));
  }, []);
  const [showProfilePanel, setShowProfilePanel] = useState(false);
  const [events, setEvents] = useState<PortalEvent[]>([]);
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<{ id: string; name: string } | null>(null);
  const [showNewEventModal, setShowNewEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<PortalEvent | null>(null);
  const [invitingEvent, setInvitingEvent] = useState<PortalEvent | null>(null);

  const [rightPanel, setRightPanel] = useState<'forms' | 'responses'>('forms');
  const [rightBuilderEvent, setRightBuilderEvent] = useState<PortalEvent | null>(null);
  const [rightBuilderStartInBuilder, setRightBuilderStartInBuilder] = useState(false);
  const [portalView, setPortalView] = useState<'list' | 'calendar' | 'map'>('list');
  const [portalCalMonth, setPortalCalMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0,0,0,0); return d; });
  // Filter state
  const [cityFilter, setCityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [customCities, setCustomCities] = useState<string[]>([]);
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [customTags, setCustomTags] = useState<string[]>([]);
  const [managedCityOrder, setManagedCityOrder] = useState<string[]>([]);
  const [managedCategoryOrder, setManagedCategoryOrder] = useState<string[]>([]);
  const [managedTagOrder, setManagedTagOrder] = useState<string[]>([]);
  const [showCityInput, setShowCityInput] = useState(false);
  const [showCategoryInput, setShowCategoryInput] = useState(false);
  const [showTagInput, setShowTagInput] = useState(false);
  const [newCityInput, setNewCityInput] = useState('');
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [newTagInput, setNewTagInput] = useState('');

  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [activeQuickDate, setActiveQuickDate] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'category'>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [showDateMenu, setShowDateMenu] = useState(false);
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showEditFilters, setShowEditFilters] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareDefaultView, setShareDefaultView] = useState<'list' | 'calendar' | 'map'>('list');
  const [allFormsList, setAllFormsList] = useState<{ eventId: string; eventName: string; slug: string; formName: string }[]>([]);
  const [selectedForm, setSelectedForm] = useState<{ eventId: string; eventName: string; slug: string; formName: string } | null>(null);
  const [formConfig, setFormConfig] = useState<RsvpFormConfig | null>(null);
  const [formResponses, setFormResponses] = useState<Record<string, string>[]>([]);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [dateMenuTop, setDateMenuTop] = useState(0);
  const [sortMenuTop, setSortMenuTop] = useState(0);
  const [editFiltersTop, setEditFiltersTop] = useState(0);

  const dateMenuRef = useRef<HTMLDivElement>(null);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const navMenuRef = useRef<HTMLDivElement>(null);
  const editFiltersWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) setShowDateMenu(false);
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) setShowSortMenu(false);
      if (navMenuRef.current && !navMenuRef.current.contains(e.target as Node)) setShowNavMenu(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    async function checkAuth() {
      const { valid, user: verifiedUser } = await api.verifySession();
      if (!valid) { router.push('/login'); return; }
      let fullUser = verifiedUser || null;
      if (fullUser?.id) {
        const profile = await api.getProfile();
        if (profile) fullUser = profile;
      }
      setUser(fullUser);
      if (fullUser?.id) {
        const verifiedUser = fullUser;
        try {
          const stored = localStorage.getItem(STORAGE_KEY(verifiedUser.id));
          const localEvts: PortalEvent[] = stored ? JSON.parse(stored) : [];
          const remoteEvts = await api.getPortalEvents();
          // Prefer remote if it has data, else fall back to local; then sync local-only events up
          if (remoteEvts.length > 0) {
            setEvents(remoteEvts);
            localStorage.setItem(STORAGE_KEY(verifiedUser.id), JSON.stringify(remoteEvts));
          } else if (localEvts.length > 0) {
            setEvents(localEvts);
            api.savePortalEvents(localEvts);
          }
          const cc = localStorage.getItem(CUSTOM_CATS_KEY(verifiedUser.id));
          if (cc) setCustomCategories(JSON.parse(cc));
          const ct = localStorage.getItem(CUSTOM_TAGS_KEY(verifiedUser.id));
          if (ct) setCustomTags(JSON.parse(ct));
          const cci = localStorage.getItem(CUSTOM_CITIES_KEY(verifiedUser.id));
          if (cci) setCustomCities(JSON.parse(cci));
        } catch {}
      }
      setLoading(false);
    }
    checkAuth();
  }, [router]);

  function persistEvents(evts: PortalEvent[]) {
    setEvents(evts);
    if (user?.id) localStorage.setItem(STORAGE_KEY(user.id), JSON.stringify(evts));
    api.savePortalEvents(evts);
  }

  function persistCustomCategories(cats: string[]) {
    setCustomCategories(cats);
    if (user?.id) localStorage.setItem(CUSTOM_CATS_KEY(user.id), JSON.stringify(cats));
  }

  function persistCustomTags(tags: string[]) {
    setCustomTags(tags);
    if (user?.id) localStorage.setItem(CUSTOM_TAGS_KEY(user.id), JSON.stringify(tags));
  }

  function persistCustomCities(cities: string[]) {
    setCustomCities(cities);
    if (user?.id) localStorage.setItem(CUSTOM_CITIES_KEY(user.id), JSON.stringify(cities));
  }

  function handleDeleteEvent(id: string) {
    persistEvents(events.filter(e => e.id !== id));
  }

  async function handleLogout() {
    await api.logout();
    router.push('/');
  }

  const applyQuickDate = (value: string) => {
    setActiveQuickDate(value);
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = new Date();
    if (value === 'all') { setCustomDateFrom(''); setCustomDateTo(''); }
    else if (value === 'today') { setCustomDateFrom(fmt(today)); setCustomDateTo(fmt(today)); }
    else if (value === 'upcoming') { setCustomDateFrom(fmt(today)); setCustomDateTo(''); }
    else if (value === 'past') { setCustomDateFrom(''); setCustomDateTo(fmt(today)); }
    else if (value === 'weekend') {
      const day = today.getDay();
      const sat = new Date(today); sat.setDate(today.getDate() + (6 - day + 7) % 7 || 7);
      const sun = new Date(sat); sun.setDate(sat.getDate() + 1);
      setCustomDateFrom(fmt(sat)); setCustomDateTo(fmt(sun));
    } else if (value === 'month') {
      const first = new Date(today.getFullYear(), today.getMonth(), 1);
      const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      setCustomDateFrom(fmt(first)); setCustomDateTo(fmt(last));
    }
  };

  // Derived option lists
  const dynamicCities = Array.from(new Set(events.map(e => e.city).filter(Boolean)));
  const allCities = Array.from(new Set([...dynamicCities, ...customCities]));
  const displayCities = managedCityOrder.length > 0 ? managedCityOrder.filter(c => allCities.includes(c)) : allCities;

  const dynamicCategories = events.map(e => e.category).filter(Boolean) as string[];
  const allCategories = Array.from(new Set([...dynamicCategories, ...customCategories])).sort();
  const displayCategories = managedCategoryOrder.length > 0 ? managedCategoryOrder.filter(c => allCategories.includes(c)) : allCategories;

  const dynamicTags = Array.from(new Set(events.flatMap(e => e.tags || [])));
  const availableTags = Array.from(new Set([...dynamicTags, ...customTags]));
  const displayTags = managedTagOrder.length > 0 ? managedTagOrder.filter(t => availableTags.includes(t)) : availableTags;

  // Filter + sort
  const filteredEvents = events.filter(e => {
    if (cityFilter !== 'all' && e.city !== cityFilter) return false;
    if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
    if (tagFilter !== 'all' && !(e.tags || []).includes(tagFilter)) return false;
    if (!customDateFrom && !customDateTo) return true;
    if (!e.date) return false;
    const d = new Date(e.date + 'T12:00:00');
    const from = customDateFrom ? new Date(customDateFrom + 'T00:00:00') : new Date(0);
    const to = customDateTo ? new Date(customDateTo + 'T23:59:59') : new Date(8640000000000000);
    return d >= from && d <= to;
  });

  const sortedEvents = [...filteredEvents].sort((a, b) => {
    if (sortBy === 'date') {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return sortDirection === 'asc' ? da - db : db - da;
    }
    if (sortBy === 'category') {
      const ca = (a.category || '').toLowerCase();
      const cb = (b.category || '').toLowerCase();
      return sortDirection === 'asc' ? ca.localeCompare(cb) : cb.localeCompare(ca);
    }
    return sortDirection === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
  });

  const topEvents = events.slice(0, 4);

  // Load forms list from localStorage whenever events change
  useEffect(() => {
    const collected: { eventId: string; eventName: string; slug: string; formName: string }[] = [];
    for (const evt of events) {
      try {
        const stored = localStorage.getItem(`lokeet_portal_forms_list_${evt.id}`);
        if (stored) {
          const list = JSON.parse(stored) as { slug: string; name: string }[];
          for (const f of list) {
            collected.push({ eventId: evt.id, eventName: evt.name || 'Untitled', slug: f.slug, formName: f.name });
          }
        }
      } catch {}
    }
    setAllFormsList(collected);
  }, [events]);

  async function selectForm(f: { eventId: string; eventName: string; slug: string; formName: string }) {
    setSelectedForm(f);
    setLoadingResponses(true);
    setFormResponses([]);
    setFormConfig(null);
    const [responses, config] = await Promise.all([
      api.getPortalFormResponses(f.slug),
      user?.username ? api.getPublicPortalForm(user.username, f.slug) : Promise.resolve(null),
    ]);
    setFormResponses(responses);
    setFormConfig(config);
    setLoadingResponses(false);
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5]">
        <header className="bg-white border-b border-black/10 sticky top-0 z-30">
          <div className="container mx-auto px-4 py-4">
            <div className="flex items-center justify-between">
              <span className="text-3xl font-bold">Lokeet</span>
              <div className="flex items-center gap-4">
                <div className={`overflow-hidden whitespace-nowrap ${navTransition ? 'transition-all duration-300 ease-in-out' : ''} ${showNavMenu ? 'max-w-xs opacity-100' : 'max-w-0 opacity-0'}`}>
                  <div className="flex items-center gap-3 pr-1">
                    <Link href="/dashboard" className={`flex-shrink-0 text-sm font-medium text-gray-900 ${pathname === '/dashboard' ? 'px-3 py-1 border-2 border-gray-900 rounded-full' : 'hover:underline'}`}>Dashboard</Link>
                    <Link href="/portal" className={`flex-shrink-0 text-sm font-medium text-gray-900 ${pathname === '/portal' ? 'px-3 py-1 border-2 border-gray-900 rounded-full' : 'hover:underline'}`}>Portal</Link>
                  </div>
                </div>
                <button className="text-sm hover:underline">Profile</button>
                <button onClick={() => setShowNavMenu(p => { const next = !p; sessionStorage.setItem('lokeet_nav_open', String(next)); return next; })} className="p-1 hover:bg-gray-100 rounded transition-colors" title="Menu">
                  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </header>
        <main className="container mx-auto px-4 py-8">
          <div className="bg-white rounded-lg shadow p-6 mb-6 animate-pulse">
            <div className="h-4 w-32 bg-gray-200 rounded mb-3" />
            <div className="flex gap-2">
              <div className="h-9 w-28 bg-gray-200 rounded-lg" />
              <div className="h-9 w-28 bg-gray-200 rounded-lg" />
              <div className="h-9 w-28 bg-gray-200 rounded-lg" />
            </div>
          </div>
          <div className="space-y-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="bg-white rounded-lg shadow p-6 animate-pulse">
                <div className="h-5 w-48 bg-gray-200 rounded mb-2" />
                <div className="h-4 w-32 bg-gray-200 rounded mb-2" />
                <div className="h-4 w-40 bg-gray-200 rounded" />
              </div>
            ))}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5]">
      {/* Header */}
      <header className="bg-white border-b border-black/10 sticky top-0 z-30">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <span className="text-3xl font-bold">Lokeet</span>
            <div className="flex items-center gap-4">
              <div className={`overflow-hidden whitespace-nowrap ${navTransition ? 'transition-all duration-300 ease-in-out' : ''} ${showNavMenu ? 'max-w-xs opacity-100' : 'max-w-0 opacity-0'}`}>
                <div className="flex items-center gap-3 pr-1">
                  <Link href="/dashboard" className={`flex-shrink-0 text-sm font-medium text-gray-900 ${pathname === '/dashboard' ? 'px-3 py-1 border-2 border-gray-900 rounded-full' : 'hover:underline'}`}>
                    Dashboard
                  </Link>
                  <Link href="/portal" className={`flex-shrink-0 text-sm font-medium text-gray-900 ${pathname === '/portal' ? 'px-3 py-1 border-2 border-gray-900 rounded-full' : 'hover:underline'}`}>
                    Portal
                  </Link>
                </div>
              </div>
              <button onClick={() => setShowProfilePanel(true)} className="text-sm hover:underline">Profile</button>
              <button onClick={() => setShowNavMenu(p => { const next = !p; sessionStorage.setItem('lokeet_nav_open', String(next)); return next; })} className="p-1 hover:bg-gray-100 rounded transition-colors" title="Menu">
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="3" y1="6" x2="21" y2="6"/>
                  <line x1="3" y1="12" x2="21" y2="12"/>
                  <line x1="3" y1="18" x2="21" y2="18"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Filter strip */}
      <div className="bg-white border-b border-black/5">
        <style>{`
          .portal-filter-scroll::-webkit-scrollbar { display: none; }
          .portal-filter-scroll { -ms-overflow-style: none; scrollbar-width: none; }
        `}</style>
        {events.length === 0 && (
          <style>{`
            @keyframes border-pulse {
              0%, 100% { border-color: #111827; }
              50% { border-color: #42a746; }
            }
            .new-event-pulse { animation: border-pulse 1.8s ease-in-out infinite; }
          `}</style>
        )}
        <div className="container mx-auto px-4 py-2">
          <div className="flex flex-wrap gap-2 items-center">
            <span className="text-xs text-gray-400 flex-shrink-0">Showing:</span>
            <DeletableSelect
              value={cityFilter}
              onChange={setCityFilter}
              defaultLabel="All Cities"
              options={displayCities.map(c => ({ value: c, label: c, deletable: customCities.includes(c) }))}
              onDelete={(c) => { persistCustomCities(customCities.filter(x => x !== c)); if (cityFilter === c) setCityFilter('all'); }}
              addNewLabel="+ Add new city…"
              onAddNew={() => { setShowCityInput(true); setShowCategoryInput(false); setShowTagInput(false); }}
            />
            <DeletableSelect
              value={categoryFilter}
              onChange={(v) => { setCategoryFilter(v); setTagFilter('all'); }}
              defaultLabel="All Categories"
              options={displayCategories.map(c => ({ value: c, label: c, deletable: customCategories.includes(c) }))}
              onDelete={(c) => { persistCustomCategories(customCategories.filter(x => x !== c)); if (categoryFilter === c) { setCategoryFilter('all'); setTagFilter('all'); } }}
              addNewLabel="+ Add new category…"
              onAddNew={() => { setShowCategoryInput(true); setShowCityInput(false); setShowTagInput(false); }}
            />
            <DeletableSelect
              value={tagFilter}
              onChange={setTagFilter}
              defaultLabel="All Tags"
              options={displayTags.map(t => ({ value: t, label: t, deletable: customTags.includes(t) }))}
              onDelete={(t) => { persistCustomTags(customTags.filter(x => x !== t)); if (tagFilter === t) setTagFilter('all'); }}
              addNewLabel="+ Add new tag…"
              onAddNew={() => { setShowTagInput(true); setShowCityInput(false); setShowCategoryInput(false); }}
            />
            <div className="flex gap-2 items-center ml-auto flex-shrink-0">
              {/* Date filter */}
              <div ref={dateMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => { if (dateMenuRef.current) setDateMenuTop(dateMenuRef.current.getBoundingClientRect().bottom + 4); setShowDateMenu(p => !p); setShowSortMenu(false); setShowEditFilters(false); }}
                  className={`p-2 border rounded-lg hover:bg-gray-50 transition-colors ${(customDateFrom || customDateTo) ? 'border-gray-900 bg-gray-100' : ''}`}
                  title="Filter by date"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                    <line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
                    <line x1="3" y1="10" x2="21" y2="10"/>
                  </svg>
                </button>
                {showDateMenu && (
                  <div
                    className="fixed left-1/2 -translate-x-1/2 w-[90vw] sm:absolute sm:left-auto sm:translate-x-0 sm:right-0 sm:top-11 sm:w-auto sm:min-w-[300px] bg-white border border-gray-200 rounded-xl shadow-xl z-30 p-4"
                    style={isMobile() ? { top: dateMenuTop } : undefined}
                  >
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Date range</p>
                    <div className="mb-4">
                      <DateRangePicker
                        startDate={customDateFrom}
                        endDate={customDateTo}
                        onChange={(start, end) => { setCustomDateFrom(start); setCustomDateTo(end); setActiveQuickDate(''); }}
                      />
                    </div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Quick select</p>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { value: 'today', label: 'Today' },
                        { value: 'weekend', label: 'This Weekend' },
                        { value: 'month', label: 'This Month' },
                        { value: 'upcoming', label: 'Upcoming' },
                        { value: 'past', label: 'Previous' },
                      ].map(opt => (
                        <button key={opt.value} type="button"
                          onClick={() => applyQuickDate(opt.value)}
                          className={`px-3 py-1 rounded-full text-xs border transition-colors ${activeQuickDate === opt.value ? 'border-gray-900 bg-gray-100 font-semibold' : 'border-gray-200 hover:bg-gray-50'}`}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Edit Filters */}
              <div ref={editFiltersWrapRef} className="relative">
                <button
                  type="button"
                  onClick={() => { if (editFiltersWrapRef.current) setEditFiltersTop(editFiltersWrapRef.current.getBoundingClientRect().bottom + 4); setShowEditFilters(p => !p); setShowDateMenu(false); setShowSortMenu(false); }}
                  className={`p-2 border rounded-lg hover:bg-gray-50 transition-colors ${showEditFilters ? 'border-gray-900 bg-gray-100' : ''}`}
                  title="Edit Filters"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="4" y1="6" x2="20" y2="6"/><circle cx="8" cy="6" r="2" fill="currentColor" stroke="none"/>
                    <line x1="4" y1="12" x2="20" y2="12"/><circle cx="16" cy="12" r="2" fill="currentColor" stroke="none"/>
                    <line x1="4" y1="18" x2="20" y2="18"/><circle cx="10" cy="18" r="2" fill="currentColor" stroke="none"/>
                  </svg>
                </button>
                {showEditFilters && (
                  <EditFiltersPopup
                    cities={displayCities} categories={displayCategories} tags={displayTags}
                    customCities={customCities} customCategories={customCategories} customTags={customTags}
                    onDeleteCity={(v) => { persistCustomCities(customCities.filter(x => x !== v)); if (cityFilter === v) setCityFilter('all'); }}
                    onDeleteCategory={(v) => { persistCustomCategories(customCategories.filter(x => x !== v)); if (categoryFilter === v) { setCategoryFilter('all'); setTagFilter('all'); } }}
                    onDeleteTag={(v) => { persistCustomTags(customTags.filter(x => x !== v)); if (tagFilter === v) setTagFilter('all'); }}
                    onAddCity={(v) => persistCustomCities([...customCities, v])}
                    onAddCategory={(v) => persistCustomCategories([...customCategories, v])}
                    onAddTag={(v) => persistCustomTags([...customTags, v])}
                    onSave={(cities, categories, tags) => { setManagedCityOrder(cities); setManagedCategoryOrder(categories); setManagedTagOrder(tags); }}
                    onClose={() => setShowEditFilters(false)}
                    mobileTop={editFiltersTop}
                  />
                )}
              </div>

              {/* Sort */}
              <div ref={sortMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => { if (sortMenuRef.current) setSortMenuTop(sortMenuRef.current.getBoundingClientRect().bottom + 4); setShowSortMenu(p => !p); setShowDateMenu(false); setShowEditFilters(false); }}
                  className="p-2 border rounded-lg hover:bg-gray-50 transition-colors"
                  title="Sort"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="4" y1="6" x2="20" y2="6"/>
                    <line x1="8" y1="12" x2="20" y2="12"/>
                    <line x1="12" y1="18" x2="20" y2="18"/>
                  </svg>
                </button>
                {showSortMenu && (
                  <div
                    className="fixed left-1/2 -translate-x-1/2 w-[90vw] sm:absolute sm:left-auto sm:translate-x-0 sm:right-0 sm:top-11 sm:w-auto sm:min-w-[280px] bg-white border border-gray-200 rounded-xl shadow-xl z-30 p-4"
                    style={isMobile() ? { top: sortMenuTop } : undefined}
                  >
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Sort by</p>
                    <div className="flex gap-2 mb-4">
                      {(['date', 'category', 'name'] as const).map(opt => (
                        <button key={opt} type="button" onClick={() => setSortBy(opt)}
                          className={`flex-1 px-3 py-1.5 rounded-lg text-sm border transition-colors ${sortBy === opt ? 'border-gray-900 bg-gray-100 font-semibold' : 'border-gray-200 hover:bg-gray-50'}`}>
                          {opt.charAt(0).toUpperCase() + opt.slice(1)}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Order</p>
                    <div className="flex gap-2">
                      {(['asc', 'desc'] as const).map(opt => (
                        <button key={opt} type="button" onClick={() => setSortDirection(opt)}
                          className={`flex-1 px-3 py-1.5 rounded-lg text-sm border transition-colors ${sortDirection === opt ? 'border-gray-900 bg-gray-100 font-semibold' : 'border-gray-200 hover:bg-gray-50'}`}>
                          {opt === 'asc' ? '↑ Ascending' : '↓ Descending'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Share */}
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                className="p-2 border rounded-lg hover:bg-gray-50 transition-colors"
                title="Share & Embed"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                  <polyline points="15 3 21 3 21 9"/>
                  <line x1="10" y1="14" x2="21" y2="3"/>
                </svg>
              </button>

              {/* New Event button */}
              <button
                onClick={() => setShowNewEventModal(true)}
                className={`flex-shrink-0 bg-white text-gray-900 font-semibold px-5 py-2 rounded-full hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900 text-sm${events.length === 0 ? ' new-event-pulse' : ''}`}
              >
                + New Event
              </button>
            </div>
          </div>
          {/* Row 2: add-new inputs */}
          {showCityInput && (
            <div className="flex gap-2 mt-3">
              <input type="text" value={newCityInput} onChange={e => setNewCityInput(e.target.value)}
                placeholder="City, State (e.g. Orlando, FL)" autoFocus
                className="flex-1 px-3 py-1.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent" />
              <button type="button" onClick={() => { const v = newCityInput.trim(); if (v) persistCustomCities([...customCities, v]); setNewCityInput(''); setShowCityInput(false); }}
                className="px-3 py-1.5 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50">Add</button>
              <button type="button" onClick={() => { setShowCityInput(false); setNewCityInput(''); }}
                className="px-3 py-1.5 text-sm text-gray-400 hover:text-gray-600">Cancel</button>
            </div>
          )}
          {showCategoryInput && (
            <div className="flex gap-2 mt-3">
              <input type="text" value={newCategoryInput} onChange={e => setNewCategoryInput(e.target.value)}
                placeholder="e.g. Charity" autoFocus
                className="flex-1 px-3 py-1.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent" />
              <button type="button" onClick={() => { const v = newCategoryInput.trim(); if (v) persistCustomCategories([...customCategories, v]); setNewCategoryInput(''); setShowCategoryInput(false); }}
                className="px-3 py-1.5 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50">Add</button>
              <button type="button" onClick={() => { setShowCategoryInput(false); setNewCategoryInput(''); }}
                className="px-3 py-1.5 text-sm text-gray-400 hover:text-gray-600">Cancel</button>
            </div>
          )}
          {showTagInput && (
            <div className="flex gap-2 mt-3">
              <input type="text" value={newTagInput} onChange={e => setNewTagInput(e.target.value)}
                placeholder="e.g. Pet Friendly" autoFocus
                className="flex-1 px-3 py-1.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent" />
              <button type="button" onClick={() => { const v = newTagInput.trim(); if (v) persistCustomTags([...customTags, v]); setNewTagInput(''); setShowTagInput(false); }}
                className="px-3 py-1.5 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50">Add</button>
              <button type="button" onClick={() => { setShowTagInput(false); setNewTagInput(''); }}
                className="px-3 py-1.5 text-sm text-gray-400 hover:text-gray-600">Cancel</button>
            </div>
          )}
        </div>
      </div>

      {/* Main */}
      <main className="container mx-auto px-4 py-8">
        <div className="flex gap-6 items-start">

          {/* Events column — 1/3 */}
          <div className="w-1/3 min-w-0 flex-shrink-0">

          {/* ── All Events view ── */}
          <div>
        {/* All Events heading + count */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-baseline gap-3">
            <h2 className="text-xl font-bold">All Events</h2>
            <span className="text-sm text-gray-500">{events.length} event{events.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" title="List view" onClick={() => setPortalView('list')} className={`p-1.5 rounded transition-colors ${portalView === 'list' ? 'text-gray-900 bg-gray-100' : 'text-gray-400 hover:text-gray-700'}`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            </button>
            <button type="button" title="Calendar view" onClick={() => setPortalView('calendar')} className={`p-1.5 rounded transition-colors ${portalView === 'calendar' ? 'text-gray-900 bg-gray-100' : 'text-gray-400 hover:text-gray-700'}`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            </button>
            <button type="button" title="Map view" onClick={() => setPortalView('map')} className={`p-1.5 rounded transition-colors ${portalView === 'map' ? 'text-gray-900 bg-gray-100' : 'text-gray-400 hover:text-gray-700'}`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
            </button>
          </div>
        </div>

        {portalView === 'calendar' && (() => {
          const cy = portalCalMonth.getFullYear(), cm = portalCalMonth.getMonth();
          const daysInMonth = new Date(cy, cm + 1, 0).getDate();
          const startDow = new Date(cy, cm, 1).getDay();
          const byDate: Record<string, typeof sortedEvents> = {};
          sortedEvents.forEach(e => { const d = e.date?.slice(0,10); if (d) { byDate[d] = [...(byDate[d]||[]), e]; } });
          const todayStr = new Date().toISOString().slice(0,10);
          const monthLabel = portalCalMonth.toLocaleString('default', {month:'long', year:'numeric'});
          return (
            <div className="bg-white rounded-lg shadow p-4 mb-4">
              <div className="flex items-center justify-between mb-4">
                <button type="button" onClick={() => setPortalCalMonth(new Date(cy, cm-1, 1))} className="p-1.5 rounded hover:bg-gray-100 transition-colors">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
                </button>
                <span className="font-semibold text-sm">{monthLabel}</span>
                <button type="button" onClick={() => setPortalCalMonth(new Date(cy, cm+1, 1))} className="p-1.5 rounded hover:bg-gray-100 transition-colors">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6"/></svg>
                </button>
              </div>
              <div className="grid grid-cols-7 text-center text-xs text-gray-400 mb-1">
                {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <div key={d} className="py-1 font-medium">{d}</div>)}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {Array.from({length: startDow}).map((_,i) => <div key={`e${i}`} />)}
                {Array.from({length: daysInMonth}).map((_,i) => {
                  const day = i+1;
                  const k = `${cy}-${String(cm+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
                  const items = byDate[k] || [];
                  const isToday = k === todayStr;
                  return (
                    <div key={day} className={`min-h-[3.5rem] p-1 rounded-lg ${isToday ? 'bg-gray-50' : ''}`}>
                      <div className={`text-xs mb-0.5 w-5 h-5 flex items-center justify-center mx-auto rounded-full ${isToday ? 'bg-gray-900 text-white font-bold' : 'text-gray-500'}`}>{day}</div>
                      {items.slice(0,2).map((evt,idx) => (
                        <div key={idx} title={evt.name} className="truncate text-[10px] bg-gray-800 text-white rounded px-1 mb-0.5 leading-4">{evt.name||'—'}</div>
                      ))}
                      {items.length > 2 && <div className="text-[10px] text-gray-400 text-center">+{items.length-2}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {portalView === 'map' && (
          <div className="mb-4">
            <MapView
              pins={sortedEvents.map(evt => ({
                address: evt.address,
                city: evt.city,
                state: evt.state,
                title: evt.name || 'Event',
                subtitle: [evt.address, evt.city].filter(Boolean).join(', '),
              }))}
            />
          </div>
        )}

        {/* Events List */}
        {portalView === 'list' && (<div className="space-y-4">
          {sortedEvents.length === 0 ? (
            <div className="bg-white rounded-lg shadow p-12 text-center">
              <p className="text-xl text-gray-500 mb-4">{events.length === 0 ? 'No events yet' : 'No events match your filters'}</p>
              {events.length === 0 && <p className="text-gray-400">Click "+ New Event" to add your first event.</p>}
            </div>
          ) : (
            sortedEvents.map(evt => (
              <div key={evt.id} className="bg-white rounded-lg shadow p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start gap-2 mb-1">
                      <h3 className="text-lg font-semibold">{evt.name || 'Untitled'}</h3>
                      {evt.category && <span className="flex-shrink-0 mt-1 px-2 py-0.5 rounded-full text-xs border border-gray-200 text-gray-500">{evt.category}</span>}
                    </div>
                    {evt.date && (
                      <div className="flex items-center gap-1 text-sm text-[#42a746] font-medium mb-2">
                        <Calendar className="w-4 h-4" />
                        <span>{formatDateRange(evt.date, evt.end_date)}</span>
                        {evt.recurring && evt.recurring !== 'none' && (
                          <span className="text-gray-400 font-normal ml-1">· {recurringLabel(evt.recurring, evt.date)}</span>
                        )}
                      </div>
                    )}
                    {evt.address && <p className="text-sm text-gray-600 mb-1">{evt.address}</p>}
                    {evt.city && <p className="text-xs text-gray-400 mb-2">{evt.city}{evt.state ? `, ${evt.state}` : ''}</p>}
                    {(evt.tags || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {(evt.tags || []).map(tag => (
                          <span key={tag} className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600 border border-gray-200">{tag}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button onClick={() => setInvitingEvent(evt)} className="text-gray-400 hover:text-gray-700 transition" title="Invite people">
                      <Mail className="w-4 h-4" />
                    </button>
                    <button onClick={() => setEditingEvent(evt)} className="text-gray-400 hover:text-gray-700 transition" title="Edit event">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => {
                      if (localStorage.getItem(DELETE_PREF_KEY) === 'true') {
                        handleDeleteEvent(evt.id);
                      } else {
                        setPendingDeleteEvent({ id: evt.id, name: evt.name || 'Untitled' });
                      }
                    }} className="text-red-500 hover:text-red-700 transition" title="Delete event">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>)}
          </div> {/* end All Events */}

          </div> {/* end Events column */}

          {/* Right column — 2/3 */}
          <div className="flex-1 min-w-0">
            <div className="bg-white rounded-lg shadow p-6">
              {/* Forms / Responses toggle */}
              <div className="flex gap-1 mb-5">
                {(['forms', 'responses'] as const).map(p => (
                  <button key={p} onClick={() => setRightPanel(p)}
                    className={`px-3 py-1.5 text-sm font-medium rounded-full transition-colors capitalize ${rightPanel === p ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'}`}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </button>
                ))}
                {rightPanel === 'responses' && selectedForm && (
                  <span className="ml-auto text-sm text-gray-500 self-center">{selectedForm.formName} · {selectedForm.eventName}</span>
                )}
              </div>

              {rightPanel === 'forms' ? (
                rightBuilderEvent ? (
                  <PublicFormBuilder
                    event={rightBuilderEvent}
                    displayName={user?.display_name || user?.username || ''}
                    username={user?.username || ''}
                    onClose={() => { setRightBuilderEvent(null); setRightBuilderStartInBuilder(false); }}
                    startInBuilder={rightBuilderStartInBuilder}
                  />
                ) : (
                /* ── All Forms view ── */
                <div className="space-y-4">
                  <div className="flex items-baseline gap-3 mb-1">
                    <h2 className="text-xl font-bold">All Forms</h2>
                    <span className="text-sm text-gray-500">{allFormsList.length} form{allFormsList.length !== 1 ? 's' : ''}</span>
                  </div>

                  {/* Your Forms */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Your Forms</p>
                    {allFormsList.length === 0 ? (
                      <div className="bg-white border-2 border-dashed border-gray-200 rounded-xl p-6 text-center">
                        <p className="text-sm text-gray-400">No forms yet</p>
                        <p className="text-xs text-gray-300 mt-1">Click the mail icon on an event to create your first form.</p>
                      </div>
                    ) : (
                      allFormsList.map(f => (
                        <button key={f.slug} type="button"
                          onClick={() => {
                            const evt = events.find(e => e.id === f.eventId);
                            if (evt) { setRightBuilderEvent(evt); }
                          }}
                          className="w-full text-left bg-white border-2 border-gray-100 rounded-xl p-4 hover:border-gray-300 transition-colors">
                          <p className="font-semibold text-gray-900 text-sm">{f.formName || 'Untitled Form'}</p>
                          <p className="text-xs text-gray-400 mt-0.5">{f.eventName}</p>
                        </button>
                      ))
                    )}
                  </div>

                  {/* Templates */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Templates</p>
                    <div className="bg-white border-2 border-gray-100 rounded-xl overflow-hidden">
                      <div className="flex items-stretch">
                        <div className="flex-1 p-4 flex items-start gap-3">
                          <div className="w-8 h-8 rounded-lg bg-gray-900 flex items-center justify-center flex-shrink-0 mt-0.5">
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="3" y="3" width="18" height="18" rx="3"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/>
                            </svg>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-gray-900 text-sm mb-0.5">Public Intake Form</p>
                            <p className="text-xs text-gray-400 leading-snug">Pre-filled with event info and standard name + email fields.</p>
                          </div>
                        </div>
                        <div className="border-l border-gray-100 flex-shrink-0 flex items-center">
                          <button type="button"
                            onClick={() => { const evt = events[0]; if (evt) { setRightBuilderEvent(evt); setRightBuilderStartInBuilder(false); } }}
                            disabled={events.length === 0}
                            title="Edit template"
                            className="h-full px-2 flex items-center justify-center text-gray-300 hover:text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                          </button>
                          <button type="button"
                            onClick={() => { const evt = events[0]; if (evt) { setRightBuilderEvent(evt); setRightBuilderStartInBuilder(true); } }}
                            disabled={events.length === 0}
                            title="Create new form from template"
                            className="h-full px-3 flex items-center justify-center text-gray-300 hover:text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Custom Form */}
                    <div className="bg-white border-2 border-gray-100 rounded-xl overflow-hidden">
                      <div className="flex items-stretch">
                        <div className="flex-1 p-4 flex items-start gap-3">
                          <div className="w-8 h-8 rounded-lg bg-gray-200 flex items-center justify-center flex-shrink-0 mt-0.5">
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-600">
                              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                            </svg>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-gray-900 text-sm mb-0.5">Custom Form</p>
                            <p className="text-xs text-gray-400 leading-snug">Blank form — add only what you need.</p>
                          </div>
                        </div>
                        <div className="border-l border-gray-100 flex-shrink-0 flex items-center">
                          <button type="button"
                            onClick={() => { const evt = events[0]; if (evt) { setRightBuilderEvent(evt); setRightBuilderStartInBuilder(false); } }}
                            disabled={events.length === 0}
                            title="Edit template"
                            className="h-full px-2 flex items-center justify-center text-gray-300 hover:text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                          </button>
                          <button type="button"
                            onClick={() => { const evt = events[0]; if (evt) { setRightBuilderEvent(evt); setRightBuilderStartInBuilder(true); } }}
                            disabled={events.length === 0}
                            title="Create custom form"
                            className="h-full px-3 flex items-center justify-center text-gray-300 hover:text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                )
              ) : (
                /* ── Responses view ── */
                <>
                  {allFormsList.length === 0 ? (
                    <div className="text-center py-12">
                      <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3">
                        <Mail className="w-5 h-5 text-gray-400" />
                      </div>
                      <p className="text-gray-500 text-sm">No forms yet.</p>
                      <p className="text-gray-400 text-xs mt-1">Click the mail icon on an event to create a form and collect responses.</p>
                    </div>
                  ) : !selectedForm ? (
                    <div className="text-center py-12">
                      <p className="text-gray-400 text-sm">Select a form to view responses</p>
                      <div className="mt-4 flex flex-wrap gap-2 justify-center">
                        {allFormsList.map(f => (
                          <button key={f.slug} onClick={() => selectForm(f)}
                            className="px-3 py-1.5 text-sm border-2 border-gray-200 rounded-full hover:border-gray-900 transition-colors">
                            {f.formName}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : loadingResponses ? (
                    <div className="flex justify-center py-12">
                      <div className="w-5 h-5 border-2 border-gray-300 border-t-gray-900 rounded-full animate-spin" />
                    </div>
                  ) : formResponses.length === 0 ? (
                    <div className="text-center py-12">
                      <p className="text-gray-500 text-sm font-medium">No responses yet</p>
                      <p className="text-gray-400 text-xs mt-1">Share the form link to start collecting responses.</p>
                      {user?.username && (
                        <div className="mt-4 flex items-center gap-2 max-w-sm mx-auto">
                          <input readOnly
                            value={`${typeof window !== 'undefined' ? window.location.origin : 'https://lokeet.io'}/${user.username}/form/${selectedForm.slug}`}
                            className="flex-1 px-3 py-2 border rounded-lg text-xs bg-gray-50 text-gray-600 truncate"
                          />
                          <button onClick={(e) => {
                            const url = `${window.location.origin}/${user?.username}/form/${selectedForm.slug}`;
                            navigator.clipboard.writeText(url);
                            const btn = e.currentTarget; const orig = btn.textContent;
                            btn.textContent = 'Copied!'; setTimeout(() => { btn.textContent = orig; }, 1500);
                          }} className="flex-shrink-0 px-3 py-2 border-2 border-gray-900 rounded-lg text-xs font-semibold hover:bg-gray-50">Copy</button>
                        </div>
                      )}
                      <div className="mt-4 flex flex-wrap gap-2 justify-center">
                        {allFormsList.filter(f => f.slug !== selectedForm.slug).map(f => (
                          <button key={f.slug} onClick={() => selectForm(f)}
                            className="px-3 py-1.5 text-xs border border-gray-200 rounded-full hover:border-gray-900 transition-colors text-gray-600">
                            {f.formName}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100">
                            {formConfig
                              ? formConfig.fields.filter(f => f.id !== 'hosted_by').map(f => (
                                  <th key={f.id} className="text-left py-2 pr-4 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{f.label}</th>
                                ))
                              : Object.keys(formResponses[0] || {}).map(k => (
                                  <th key={k} className="text-left py-2 pr-4 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{k}</th>
                                ))
                            }
                          </tr>
                        </thead>
                        <tbody>
                          {formResponses.map((row, i) => (
                            <tr key={i} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                              {formConfig
                                ? formConfig.fields.filter(f => f.id !== 'hosted_by').map(f => (
                                    <td key={f.id} className="py-2 pr-4 text-gray-700">{row[f.id] || '—'}</td>
                                  ))
                                : Object.keys(formResponses[0] || {}).map(k => (
                                    <td key={k} className="py-2 pr-4 text-gray-700">{row[k] || '—'}</td>
                                  ))
                              }
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="text-xs text-gray-400 mt-3">{formResponses.length} response{formResponses.length !== 1 ? 's' : ''}</p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {allFormsList.filter(f => f.slug !== selectedForm.slug).map(f => (
                          <button key={f.slug} onClick={() => selectForm(f)}
                            className="px-3 py-1.5 text-xs border border-gray-200 rounded-full hover:border-gray-900 transition-colors text-gray-600">
                            {f.formName}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

        </div> {/* end flex columns */}
      </main>

      {/* Footer */}
      <footer className="border-t border-black/10 py-12 mt-8">
        <div className="container mx-auto px-4 text-center">
          <p className="text-sm opacity-70">Made with ❤️ for Locals</p>
        </div>
      </footer>

      {showShareModal && (() => {
        const username = user?.username || '';
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lokeet.io';
        const base = `${origin}/${username}/events`;

        // Build filtered URL with all active filters
        const fp = new URLSearchParams();
        if (cityFilter !== 'all') fp.set('city', cityFilter);
        if (categoryFilter !== 'all') fp.set('category', categoryFilter);
        if (tagFilter !== 'all') fp.set('tag', tagFilter);
        if (customDateFrom) fp.set('dateFrom', customDateFrom);
        if (customDateTo) fp.set('dateTo', customDateTo);
        if (sortBy !== 'date') fp.set('sort', sortBy);
        if (sortDirection !== 'asc') fp.set('dir', sortDirection);
        if (shareDefaultView !== 'list') fp.set('view', shareDefaultView);
        const filteredUrl = `${base}${fp.toString() ? '?' + fp.toString() : ''}`;

        const selectionPills = [
          cityFilter !== 'all' ? `City: ${cityFilter}` : 'All Cities',
          categoryFilter !== 'all' ? `Category: ${categoryFilter}` : 'All Categories',
          tagFilter !== 'all' ? `Tag: ${tagFilter}` : 'All Tags',
          (customDateFrom || customDateTo)
            ? `Dates: ${customDateFrom || '…'} – ${customDateTo || '…'}`
            : 'All Dates',
          sortBy !== 'date' ? `Sort: ${sortBy}` : null,
          sortDirection !== 'asc' ? '↓ Descending' : null,
        ].filter(Boolean) as string[];

        function copyText(text: string, btn: HTMLButtonElement) {
          navigator.clipboard.writeText(text);
          const orig = btn.textContent; btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = orig; }, 1500);
        }
        function embedFor(url: string) {
          return `<iframe src="${url}" width="100%" height="600" style="border:none;border-radius:12px;" title="${username}'s Events on Lokeet" loading="lazy"></iframe>`;
        }

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/40" onClick={() => setShowShareModal(false)} />
            <div className="relative bg-white border-2 border-black rounded-3xl shadow-lg p-8 w-full max-w-lg max-h-[90vh] overflow-y-auto">
              <button onClick={() => setShowShareModal(false)} className="absolute top-5 right-5 text-gray-400 hover:text-gray-700 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
              <h2 className="text-2xl font-bold mb-1">Share Events</h2>
              <p className="text-sm text-gray-500 mb-6">Share a live view of your events to your website or anywhere you can add a link! Updates automatically as you add or edit on Lokeet.</p>

              {!username ? (
                <p className="text-sm text-red-500">Set a username in your profile to enable sharing.</p>
              ) : (
                <>
                  {/* Current selection */}
                  <div className="mb-6">
                    <p className="text-sm font-semibold mb-2">Current Selection</p>
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {selectionPills.map(f => (
                        <span key={f} className="px-2.5 py-1 text-xs rounded-full bg-gray-100 border border-gray-200 text-gray-600">{f}</span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input readOnly value={filteredUrl} className="flex-1 px-3 py-2 border rounded-lg text-sm bg-gray-50 text-gray-700 truncate" />
                      <button type="button" onClick={(e) => copyText(filteredUrl, e.currentTarget)}
                        className="px-4 py-2 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50 flex-shrink-0">Copy</button>
                    </div>
                  </div>

                  {/* Set Default View */}
                  <div className="border-t border-gray-100 pt-5 mb-6">
                    <p className="text-sm font-semibold mb-1">Set Default View</p>
                    <p className="text-xs text-gray-500 mb-3">Choose what view visitors see when they open your link.</p>
                    <div className="flex gap-2">
                      {(['list', 'calendar', 'map'] as const).map(v => (
                        <button key={v} type="button" onClick={() => setShareDefaultView(v)}
                          className={`flex-1 flex flex-col items-center gap-1.5 py-3 rounded-xl border-2 transition-colors ${shareDefaultView === v ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:border-gray-300'}`}>
                          {v === 'list' && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>}
                          {v === 'calendar' && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>}
                          {v === 'map' && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>}
                          <span className="text-xs font-medium capitalize">{v}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Embed code */}
                  <div className="border-t border-gray-100 pt-5">
                    <p className="text-sm font-semibold mb-2">Embed Code</p>
                    <div className="flex gap-2 items-start">
                      <textarea readOnly value={embedFor(filteredUrl)} rows={3} className="flex-1 px-3 py-2 border rounded-lg text-xs bg-gray-50 text-gray-600 resize-none font-mono" />
                      <button type="button" onClick={(e) => copyText(embedFor(filteredUrl), e.currentTarget as HTMLButtonElement)}
                        className="px-4 py-2 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50 flex-shrink-0">Copy</button>
                    </div>
                    <p className="text-xs text-gray-400 mt-2">Paste into any website to embed your live events.</p>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {pendingDeleteEvent && (
        <DeleteConfirmPopup
          itemName={pendingDeleteEvent.name}
          onConfirm={() => { handleDeleteEvent(pendingDeleteEvent.id); setPendingDeleteEvent(null); }}
          onCancel={() => setPendingDeleteEvent(null)}
        />
      )}

      {/* New Event Modal */}
      {showNewEventModal && (
        <NewEventModal
          onClose={() => setShowNewEventModal(false)}
          onSave={(evt) => {
            const newEvt: PortalEvent = { ...evt, id: `evt_${Date.now()}`, created_at: new Date().toISOString() };
            persistEvents([newEvt, ...events]);
            setShowNewEventModal(false);
          }}
          sharedCategories={displayCategories}
          sharedTags={availableTags}
          customCategories={customCategories}
          customTags={customTags}
          onAddCategory={(v) => persistCustomCategories([...customCategories, v])}
          onDeleteCategory={(v) => persistCustomCategories(customCategories.filter(x => x !== v))}
          onAddTag={(v) => persistCustomTags([...customTags, v])}
          onDeleteTag={(v) => persistCustomTags(customTags.filter(x => x !== v))}
          tagsByCategory={CATEGORY_TAGS}
        />
      )}

      {/* Edit Event Modal */}
      {editingEvent && (
        <NewEventModal
          existingEvent={editingEvent}
          onClose={() => setEditingEvent(null)}
          onSave={(evt) => {
            persistEvents(events.map(e => e.id === editingEvent.id ? { ...editingEvent, ...evt } : e));
            setEditingEvent(null);
          }}
          sharedCategories={displayCategories}
          sharedTags={availableTags}
          customCategories={customCategories}
          customTags={customTags}
          onAddCategory={(v) => persistCustomCategories([...customCategories, v])}
          onDeleteCategory={(v) => persistCustomCategories(customCategories.filter(x => x !== v))}
          onAddTag={(v) => persistCustomTags([...customTags, v])}
          onDeleteTag={(v) => persistCustomTags(customTags.filter(x => x !== v))}
          tagsByCategory={CATEGORY_TAGS}
        />
      )}

      {/* Invite Panel */}
      {invitingEvent && (
        <InvitePanel event={invitingEvent} onClose={() => setInvitingEvent(null)} displayName={user?.display_name || user?.username || ''} username={user?.username || ''} />
      )}

      {/* Profile panel */}
      {showProfilePanel && (
        <ProfilePanel
          user={user}
          onClose={() => setShowProfilePanel(false)}
          onLogout={handleLogout}
          onProfileUpdate={(u) => setUser(u)}
        />
      )}
    </div>
  );
}

// ─── Shared sub-components ───────────────────────────────────────────────────

function DeleteConfirmPopup({ itemName, onConfirm, onCancel, warning }: {
  itemName: string; onConfirm: () => void; onCancel: () => void; warning?: string;
}) {
  const [dontAsk, setDontAsk] = useState(false);
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/30" onMouseDown={(e) => e.stopPropagation()}>
      <div className="bg-white rounded-2xl shadow-xl p-6 w-80 mx-4">
        <h3 className="font-bold text-base mb-1">Are you sure you want to delete?</h3>
        <p className="text-sm text-gray-500 mb-2">"{itemName}" will be removed from the list.</p>
        {warning ? (
          <p className="text-sm text-gray-900 font-bold mb-5">{warning}</p>
        ) : (
          <label className="flex items-center gap-2 text-sm mb-5 cursor-pointer select-none">
            <input type="checkbox" checked={dontAsk} onChange={e => setDontAsk(e.target.checked)} className="w-4 h-4 accent-gray-900" />
            Don't ask me again
          </label>
        )}
        <div className="flex gap-3">
          <button type="button" onClick={onCancel} className="flex-1 py-2 border rounded-lg text-sm hover:bg-gray-50 transition-colors">Cancel</button>
          <button type="button" onClick={() => {
            if (!warning && dontAsk) localStorage.setItem(DELETE_PREF_KEY, 'true');
            onConfirm();
          }} className="flex-1 py-2 bg-red-500 text-white rounded-lg text-sm font-semibold hover:bg-red-600 transition-colors">Delete</button>
        </div>
      </div>
    </div>
  );
}

function DeletableSelect({ value, onChange, options, onDelete, defaultLabel, defaultValue = 'all', addNewLabel, onAddNew, className = '', deleteWarning, optionGroups }: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; deletable?: boolean }[];
  onDelete?: (v: string) => void;
  defaultLabel: string;
  defaultValue?: string;
  addNewLabel?: string;
  onAddNew?: () => void;
  className?: string;
  deleteWarning?: (v: string) => string | null;
  optionGroups?: { label: string; options: { value: string; label: string; deletable?: boolean }[] }[];
}) {
  const [open, setOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ value: string; warning?: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (
        ref.current && !ref.current.contains(e.target as Node) &&
        (!dropdownRef.current || !dropdownRef.current.contains(e.target as Node))
      ) setOpen(false);
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('scroll', close, true);
    return () => window.removeEventListener('scroll', close, true);
  }, [open]);

  const selectedLabel = options.find(o => o.value === value)?.label ?? (value === defaultValue ? defaultLabel : value);

  function handleToggle() {
    if (!open && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setDropdownStyle({
        position: 'fixed',
        top: rect.bottom + 4,
        left: rect.left,
        minWidth: Math.max(rect.width, 200),
        zIndex: 200,
      });
    }
    setOpen(o => !o);
  }

  function requestDelete(v: string) {
    const warning = deleteWarning?.(v) ?? undefined;
    if (!warning && typeof window !== 'undefined' && localStorage.getItem(DELETE_PREF_KEY) === 'true') {
      onDelete?.(v);
      if (value === v) onChange(defaultValue);
    } else {
      setPendingDelete({ value: v, warning });
    }
  }

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button type="button" onClick={handleToggle}
        className="w-full px-4 py-2 border rounded-lg bg-white text-sm flex items-center gap-2 min-w-[130px]">
        <span className="flex-1 text-left truncate">{value === defaultValue ? defaultLabel : selectedLabel}</span>
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}><polyline points="6 9 12 15 18 9"/></svg>
      </button>
      {open && (
        <div ref={dropdownRef} className="bg-white border border-gray-200 rounded-lg shadow-lg max-h-64 overflow-y-auto" style={dropdownStyle}>
          <button type="button" onClick={() => { onChange(defaultValue); setOpen(false); }}
            className={`w-full px-4 py-2 text-left text-sm hover:bg-gray-50 transition-colors ${value === defaultValue ? 'font-semibold' : ''}`}>
            {defaultLabel}
          </button>
          {(optionGroups ?? [{ label: '', options }]).filter(g => g.options.length > 0).map((group, gi) => (
            <div key={group.label || gi}>
              {group.label && (
                <div className="px-4 py-1 text-[10px] font-semibold text-gray-400 uppercase tracking-wide bg-gray-50 border-t border-gray-100">
                  {group.label}
                </div>
              )}
              {group.options.map(opt => (
                <div key={opt.value} className="flex items-center hover:bg-gray-50">
                  {opt.deletable && onDelete ? (
                    <button type="button" onClick={(e) => { e.stopPropagation(); requestDelete(opt.value); }}
                      className="pl-3 pr-2 py-2 text-gray-300 hover:text-red-500 transition-colors text-base leading-none flex-shrink-0 font-bold">−</button>
                  ) : (
                    <span className="pl-4" />
                  )}
                  <button type="button" onClick={() => { onChange(opt.value); setOpen(false); }}
                    className={`flex-1 pr-4 py-2 text-left text-sm transition-colors ${value === opt.value ? 'font-semibold' : ''}`}>
                    {opt.label}
                  </button>
                </div>
              ))}
            </div>
          ))}
          {addNewLabel && onAddNew && (
            <button type="button" onClick={() => { onAddNew(); setOpen(false); }}
              className="w-full px-4 py-2 text-left text-sm text-gray-400 hover:bg-gray-50 border-t border-gray-100 transition-colors">
              {addNewLabel}
            </button>
          )}
        </div>
      )}
      {pendingDelete && (
        <DeleteConfirmPopup
          itemName={pendingDelete.value}
          warning={pendingDelete.warning}
          onConfirm={() => { onDelete?.(pendingDelete.value); if (value === pendingDelete.value) onChange(defaultValue); setPendingDelete(null); }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

function EditFiltersPopup({
  cities, categories, tags,
  customCities, customCategories, customTags,
  onDeleteCity, onDeleteCategory, onDeleteTag,
  onAddCity, onAddCategory, onAddTag,
  onSave, onClose, mobileTop,
}: {
  cities: string[]; categories: string[]; tags: string[];
  customCities: string[]; customCategories: string[]; customTags: string[];
  onDeleteCity: (v: string) => void; onDeleteCategory: (v: string) => void; onDeleteTag: (v: string) => void;
  onAddCity: (v: string) => void; onAddCategory: (v: string) => void; onAddTag: (v: string) => void;
  onSave: (cities: string[], categories: string[], tags: string[]) => void;
  onClose: () => void;
  mobileTop?: number;
}) {
  const [localCities, setLocalCities] = useState([...cities]);
  const [localCategories, setLocalCategories] = useState([...categories]);
  const [localTags, setLocalTags] = useState([...tags]);
  const [pendingDelete, setPendingDelete] = useState<{ section: 'city' | 'cat' | 'tag'; value: string } | null>(null);
  const [showAdd, setShowAdd] = useState<string | null>(null);
  const [addVal, setAddVal] = useState('');
  const [sortDirs, setSortDirs] = useState<Record<string, 'asc' | 'desc'>>({});
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) { onSave(localCities, localCategories, localTags); onClose(); }
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [localCities, localCategories, localTags, onSave, onClose]);

  function doDelete(section: 'city' | 'cat' | 'tag', value: string) {
    if (section === 'city') { setLocalCities(p => p.filter(x => x !== value)); onDeleteCity(value); }
    if (section === 'cat') { setLocalCategories(p => p.filter(x => x !== value)); onDeleteCategory(value); }
    if (section === 'tag') { setLocalTags(p => p.filter(x => x !== value)); onDeleteTag(value); }
  }

  function commitAdd() {
    const v = addVal.trim(); if (!v || !showAdd) return;
    if (showAdd === 'city') { onAddCity(v); setLocalCities(p => [...p, v]); }
    if (showAdd === 'cat') { onAddCategory(v); setLocalCategories(p => [...p, v]); }
    if (showAdd === 'tag') { onAddTag(v); setLocalTags(p => [...p, v]); }
    setAddVal(''); setShowAdd(null);
  }

  function toggleSort(key: string, arr: string[], setter: (v: string[]) => void) {
    const next = sortDirs[key] === 'asc' ? 'desc' : 'asc';
    setSortDirs(prev => ({ ...prev, [key]: next }));
    setter([...arr].sort((a, b) => next === 'asc' ? a.localeCompare(b) : b.localeCompare(a)));
  }

  function SortIcon({ dir }: { dir?: 'asc' | 'desc' }) {
    if (dir === 'asc') return <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 3 18 9"/><line x1="12" y1="3" x2="12" y2="21"/></svg>;
    if (dir === 'desc') return <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 15 12 21 18 15"/><line x1="12" y1="21" x2="12" y2="3"/></svg>;
    return <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 3 18 9"/><polyline points="6 15 12 21 18 15"/></svg>;
  }

  function PillSection({ title, items, section, addPlaceholder, sortKey }: {
    title: string; items: string[]; section: 'city' | 'cat' | 'tag'; addPlaceholder: string; sortKey: string;
  }) {
    const dir = sortDirs[sortKey];
    const isCollapsed = collapsed[section];
    const arr = section === 'city' ? localCities : section === 'cat' ? localCategories : localTags;
    const setter = section === 'city' ? setLocalCities : section === 'cat' ? setLocalCategories : setLocalTags;
    return (
      <div className="mb-4 last:mb-0">
        <div className="flex items-center gap-1.5 mb-2">
          <button type="button" onClick={() => setCollapsed(p => ({ ...p, [section]: !p[section] }))}
            className="text-gray-400 hover:text-gray-700 text-xs font-bold w-3 text-left">{isCollapsed ? '>' : '˅'}</button>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{title}{isCollapsed ? '…' : ''}</p>
          {!isCollapsed && <>
            <button type="button" onClick={() => toggleSort(sortKey, arr, setter)}
              className="text-gray-300 hover:text-gray-600 transition-colors"><SortIcon dir={dir} /></button>
            <button type="button" onClick={() => { setShowAdd(section); setAddVal(''); }}
              className="text-xs text-gray-400 hover:text-gray-700">Add +</button>
          </>}
        </div>
        {!isCollapsed && <>
          <div className="flex flex-wrap gap-2 mb-2">
            {items.map(item => (
              <div key={item} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs bg-white border-gray-200 hover:border-gray-400">
                <span>{item}</span>
                <button type="button" onClick={() => {
                  if (typeof window !== 'undefined' && localStorage.getItem(DELETE_PREF_KEY) === 'true') doDelete(section, item);
                  else setPendingDelete({ section, value: item });
                }} className="text-gray-300 hover:text-red-500 transition-colors leading-none ml-0.5">×</button>
              </div>
            ))}
          </div>
          {showAdd === section && (
            <div className="flex gap-2 mb-2">
              <input autoFocus value={addVal} onChange={e => setAddVal(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') commitAdd(); if (e.key === 'Escape') { setShowAdd(null); setAddVal(''); } }}
                placeholder={addPlaceholder}
                className="flex-1 px-2.5 py-1 border rounded-lg text-xs focus:ring-1 focus:ring-[#42a746] focus:border-transparent" />
              <button type="button" onClick={commitAdd} className="px-2.5 py-1 border-2 border-gray-900 rounded-lg text-xs font-semibold hover:bg-gray-50">Add</button>
              <button type="button" onClick={() => { setShowAdd(null); setAddVal(''); }} className="px-2 py-1 text-xs text-gray-400 hover:text-gray-600">✕</button>
            </div>
          )}
        </>}
      </div>
    );
  }

  return (
    <div ref={ref}
      className="fixed left-1/2 -translate-x-1/2 w-[90vw] max-h-[70vh] overflow-y-auto sm:absolute sm:left-auto sm:translate-x-0 sm:right-0 sm:top-11 sm:w-[360px] sm:max-h-[calc(100vh-5rem)] bg-white border border-gray-200 rounded-xl shadow-xl z-30 p-4"
      style={typeof window !== 'undefined' && window.innerWidth < 640 && mobileTop ? { top: mobileTop } : undefined}
    >
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold">Edit Filters</h3>
      </div>
      <PillSection title="Cities" items={localCities} section="city" addPlaceholder="City, State (e.g. Orlando, FL)" sortKey="city" />
      <PillSection title="Categories" items={localCategories} section="cat" addPlaceholder="e.g. Charity" sortKey="cat" />
      <PillSection title="Tags" items={localTags} section="tag" addPlaceholder="e.g. Outdoor" sortKey="tag" />
      {pendingDelete && (
        <DeleteConfirmPopup
          itemName={pendingDelete.value}
          onConfirm={() => { doDelete(pendingDelete.section, pendingDelete.value); setPendingDelete(null); }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

// ─── Invite Panel ────────────────────────────────────────────────────────────

const RSVP_FORM_KEY = (eventId: string) => `lokeet_portal_rsvp_form_${eventId}`;

type InviteView = 'choose' | 'public-form' | 'direct';

function InvitePanel({ event, onClose, displayName, username }: { event: PortalEvent; onClose: () => void; displayName: string; username: string }) {
  const [view, setView] = useState<InviteView>('choose');

  const closeIcon = (
    <button onClick={onClose} className="text-gray-400 hover:text-gray-700 transition-colors flex-shrink-0 ml-4">
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
      </svg>
    </button>
  );

  const backBtn = (label: string) => (
    <button type="button" onClick={() => setView('choose')}
      className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors">
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="15 18 9 12 15 6"/>
      </svg>
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 flex-shrink-0">
          <div className="min-w-0 flex-1">
            {view !== 'choose' && <div className="mb-1">{backBtn('Invite Options')}</div>}
            <h2 className="text-lg font-bold">
              {view === 'choose' && 'Invite People'}
              {view === 'public-form' && 'Send Form'}
              {view === 'direct' && 'Email or Text'}
            </h2>
            <p className="text-sm text-gray-500 truncate">
              {[
                event.name || 'Untitled',
                event.date ? new Date(event.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null,
                event.city,
              ].filter(Boolean).join(' · ')}
            </p>
          </div>
          {closeIcon}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6">

          {/* ── Choose view ── */}
          {view === 'choose' && (
            <div className="space-y-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Choose how to invite</p>

              {/* Public form card */}
              <button
                type="button"
                onClick={() => setView('public-form')}
                className="w-full text-left bg-white border-2 border-gray-900 rounded-2xl p-5 hover:bg-gray-50 transition-colors group"
              >
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-gray-900 flex items-center justify-center flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="18" height="18" rx="3"/>
                      <line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/>
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 mb-1">Send Form</p>
                    <p className="text-sm text-gray-500 leading-snug">Create or choose a form to share — anyone with the link can fill it out to request an invite.</p>
                  </div>
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400 flex-shrink-0 mt-1">
                    <polyline points="9 18 15 12 9 6"/>
                  </svg>
                </div>
              </button>

              {/* Direct invite card — Coming Soon */}
              <button
                type="button"
                onClick={() => setView('direct')}
                className="w-full text-left bg-white border-2 border-gray-200 rounded-2xl p-5 hover:bg-gray-50 transition-colors relative"
              >
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-gray-200 flex items-center justify-center flex-shrink-0">
                    <Mail className="w-5 h-5 text-gray-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="font-semibold text-gray-500">Email or Text</p>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-400 uppercase tracking-wide">Coming Soon</span>
                    </div>
                    <p className="text-sm text-gray-400 leading-snug">Send direct invitations to specific people by email or SMS.</p>
                  </div>
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-gray-300 flex-shrink-0 mt-1">
                    <polyline points="9 18 15 12 9 6"/>
                  </svg>
                </div>
              </button>
            </div>
          )}

          {/* ── Public Form view ── */}
          {view === 'public-form' && (
            <PublicFormBuilder event={event} displayName={displayName} username={username} />
          )}

          {/* ── Direct / Coming Soon view ── */}
          {view === 'direct' && (
            <div className="flex flex-col items-center justify-center h-full text-center gap-5 py-12">
              <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center">
                <Mail className="w-7 h-7 text-gray-400" />
              </div>
              <div>
                <h3 className="text-xl font-bold mb-2">Coming Soon</h3>
                <p className="text-sm text-gray-500 max-w-xs leading-relaxed">Direct email and text invitations are on the way. For now, use the public invite form to let people sign up.</p>
              </div>
              <button
                type="button"
                onClick={() => setView('public-form')}
                className="px-6 py-2.5 rounded-full border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors"
              >
                Use Public Form Instead
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}

// ─── Public Form Builder ──────────────────────────────────────────────────────

const FORMS_LIST_KEY = (eventId: string) => `lokeet_portal_forms_list_${eventId}`;
const TEMPLATE_KEY = (type: 'public-intake' | 'custom') => `lokeet_template_${type}`;

function toSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'form';
}

function PublicFormBuilder({ event, displayName, username, onClose, startInBuilder }: { event: PortalEvent; displayName: string; username: string; onClose?: () => void; startInBuilder?: boolean }) {

  function loadForms(): RsvpFormConfig[] {
    try {
      const listKey = FORMS_LIST_KEY(event.id);
      const listData = localStorage.getItem(listKey);
      if (listData) return JSON.parse(listData);
      // Migrate from old single-form key
      const oldData = localStorage.getItem(RSVP_FORM_KEY(event.id));
      if (oldData) {
        const old = JSON.parse(oldData);
        const list = [old];
        localStorage.setItem(listKey, JSON.stringify(list));
        return list;
      }
      return [];
    } catch { return []; }
  }

  const initialForms = loadForms();
  const [forms, setForms] = useState<RsvpFormConfig[]>(initialForms);
  const [panelView, setPanelView] = useState<'list' | 'detail' | 'builder'>(startInBuilder ? 'builder' : 'list');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [showingResponses, setShowingResponses] = useState(false);
  const [responses, setResponses] = useState<Record<string, string>[] | null>(null);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [copied, setCopied] = useState(false);

  // Builder state
  const [formName, setFormName] = useState(startInBuilder ? (event.name ?? '') : '');
  const [formDescription, setFormDescription] = useState('');
  const [hostedBy, setHostedBy] = useState(displayName);
  const [submitButtonText, setSubmitButtonText] = useState('Request Invite');
  const [nameFieldLabel, setNameFieldLabel] = useState('Full Name');
  const [confirmationHeader, setConfirmationHeader] = useState("You're on the list!");
  const [confirmationSubheader, setConfirmationSubheader] = useState("Thank you for your interest! We'll be in touch soon.");
  const [confirmationSignature, setConfirmationSignature] = useState(displayName ? `Hosted by ${displayName}` : '');
  const [builderStep, setBuilderStep] = useState<'fields' | 'confirmation'>('fields');
  const [editingNameLabel, setEditingNameLabel] = useState(false);
  const [customFields, setCustomFields] = useState<{ id: string; label: string; required: boolean; type: string; options?: string[] }[]>([]);
  const [addingField, setAddingField] = useState(false);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState('text');
  const [newFieldOptions, setNewFieldOptions] = useState(['Yes', 'No']);
  const [newOptionDraft, setNewOptionDraft] = useState('');
  const [editingFieldIdx, setEditingFieldIdx] = useState<number | null>(null);
  const [editFieldLabel, setEditFieldLabel] = useState('');
  const [editFieldType, setEditFieldType] = useState('text');
  const [editFieldOptions, setEditFieldOptions] = useState<string[]>([]);
  const [editOptionDraft, setEditOptionDraft] = useState('');
  const [pendingDeleteField, setPendingDeleteField] = useState<{ idx: number; label: string } | null>(null);
  const nameLabelRef = useRef<HTMLInputElement>(null);
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [includeNameField, setIncludeNameField] = useState(true);
  const [includeEmailField, setIncludeEmailField] = useState(true);
  const [isEditingTemplate, setIsEditingTemplate] = useState(false);
  const [editingTemplateType, setEditingTemplateType] = useState<'public-intake' | 'custom' | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [templateDescription, setTemplateDescription] = useState('');

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lokeet.io';

  function getFormLink(f: RsvpFormConfig): string {
    const slug = toSlug(f.formName || event.name || 'form');
    return username ? `${origin}/${username}/form/${slug}` : `${origin}/rsvp/${event.id}`;
  }

  function openBuilder(idx: number | null) {
    if (idx !== null && forms[idx]) {
      const f = forms[idx];
      setFormName(f.formName);
      setFormDescription(f.description ?? '');
      setHostedBy(f.hostedBy);
      setNameFieldLabel(f.nameFieldLabel);
      setSubmitButtonText(f.submitButtonText ?? 'Request Invite');
      setConfirmationHeader(f.confirmationHeader);
      setConfirmationSubheader(f.confirmationSubheader);
      setConfirmationSignature(f.confirmationSignature);
      setCustomFields(f.fields.filter(x => !['name', 'email', 'hosted_by'].includes(x.id)).map(x => ({ ...x, type: x.type ?? 'text' })));
      const hasName = f.fields.some(x => x.id === 'name');
      const hasEmail = f.fields.some(x => x.id === 'email');
      setIncludeNameField(hasName);
      setIncludeEmailField(hasEmail);
      setIsCustomMode(!hasName || !hasEmail);
    } else {
      // Public Intake Form template — load saved template or fall back to defaults
      const saved = (() => { try { const r = localStorage.getItem(TEMPLATE_KEY('public-intake')); return r ? JSON.parse(r) : null; } catch { return null; } })();
      setFormName(event.name ?? '');
      setFormDescription(saved?.description ?? '');
      setHostedBy(saved?.hostedBy ?? displayName);
      setNameFieldLabel(saved?.nameFieldLabel ?? 'Full Name');
      setSubmitButtonText(saved?.submitButtonText ?? 'Request Invite');
      setConfirmationHeader(saved?.confirmationHeader ?? "You're on the list!");
      setConfirmationSubheader(saved?.confirmationSubheader ?? "Thank you for your interest! We'll be in touch soon.");
      setConfirmationSignature(saved?.confirmationSignature ?? (displayName ? `Hosted by ${displayName}` : ''));
      setCustomFields(saved?.customFields ?? []);
      setIncludeNameField(true);
      setIncludeEmailField(true);
      setIsCustomMode(false);
    }
    setIsEditingTemplate(false);
    setEditingTemplateType(null);
    setBuilderStep('fields');
    setAddingField(false);
    setEditingFieldIdx(null);
    setEditingNameLabel(false);
    setNewFieldLabel('');
    setNewFieldType('text');
    setNewFieldOptions(['Yes', 'No']);
    setNewOptionDraft('');
    setActiveIdx(idx);
    setPanelView('builder');
  }

  function openCustomBuilder() {
    const saved = (() => { try { const r = localStorage.getItem(TEMPLATE_KEY('custom')); return r ? JSON.parse(r) : null; } catch { return null; } })();
    setFormName(saved?.formName ?? '');
    setFormDescription(saved?.description ?? '');
    setHostedBy(saved?.hostedBy ?? '');
    setNameFieldLabel(saved?.nameFieldLabel ?? 'Full Name');
    setSubmitButtonText(saved?.submitButtonText ?? '');
    setConfirmationHeader(saved?.confirmationHeader ?? '');
    setConfirmationSubheader(saved?.confirmationSubheader ?? '');
    setConfirmationSignature(saved?.confirmationSignature ?? '');
    setCustomFields(saved?.customFields ?? []);
    setIncludeNameField(saved?.includeNameField ?? true);
    setIncludeEmailField(saved?.includeEmailField ?? true);
    setIsCustomMode(true);
    setIsEditingTemplate(false);
    setEditingTemplateType(null);
    setBuilderStep('fields');
    setAddingField(false);
    setEditingFieldIdx(null);
    setEditingNameLabel(false);
    setNewFieldLabel('');
    setNewFieldType('text');
    setNewFieldOptions(['Yes', 'No']);
    setNewOptionDraft('');
    setActiveIdx(null);
    setPanelView('builder');
  }

  function openEditTemplate(type: 'public-intake' | 'custom') {
    const saved = (() => { try { const r = localStorage.getItem(TEMPLATE_KEY(type)); return r ? JSON.parse(r) : null; } catch { return null; } })();
    const isCustom = type === 'custom';
    setTemplateName(saved?.templateName ?? '');
    setTemplateDescription(saved?.templateDescription ?? '');
    setFormName(saved?.formName ?? '');
    setFormDescription(saved?.description ?? '');
    setHostedBy(saved?.hostedBy ?? (isCustom ? '' : displayName));
    setNameFieldLabel(saved?.nameFieldLabel ?? 'Full Name');
    setSubmitButtonText(saved?.submitButtonText ?? (isCustom ? '' : 'Request Invite'));
    setConfirmationHeader(saved?.confirmationHeader ?? (isCustom ? '' : "You're on the list!"));
    setConfirmationSubheader(saved?.confirmationSubheader ?? (isCustom ? '' : "Thank you for your interest! We'll be in touch soon."));
    setConfirmationSignature(saved?.confirmationSignature ?? (isCustom ? '' : (displayName ? `Hosted by ${displayName}` : '')));
    setCustomFields(saved?.customFields ?? []);
    setIncludeNameField(saved?.includeNameField ?? true);
    setIncludeEmailField(saved?.includeEmailField ?? true);
    setIsCustomMode(isCustom);
    setIsEditingTemplate(true);
    setEditingTemplateType(type);
    setBuilderStep('fields');
    setAddingField(false);
    setEditingFieldIdx(null);
    setEditingNameLabel(false);
    setNewFieldLabel('');
    setNewFieldType('text');
    setNewFieldOptions(['Yes', 'No']);
    setNewOptionDraft('');
    setActiveIdx(null);
    setPanelView('builder');
  }

  function saveTemplate() {
    if (!editingTemplateType) return;
    const data = {
      templateName,
      templateDescription,
      formName,
      description: formDescription,
      hostedBy,
      nameFieldLabel,
      submitButtonText,
      confirmationHeader,
      confirmationSubheader,
      confirmationSignature,
      customFields,
      includeNameField,
      includeEmailField,
    };
    localStorage.setItem(TEMPLATE_KEY(editingTemplateType), JSON.stringify(data));
    setIsEditingTemplate(false);
    setEditingTemplateType(null);
    setPanelView('list');
  }

  function saveForm() {
    const slug = toSlug(formName || event.name || 'form');
    const config: RsvpFormConfig = {
      formName,
      description: formDescription || undefined,
      hostedBy,
      nameFieldLabel,
      submitButtonText: submitButtonText || undefined,
      confirmationHeader,
      confirmationSubheader,
      confirmationSignature,
      fields: [
        ...(!isCustomMode || includeNameField ? [{ id: 'name', label: nameFieldLabel, required: false }] : []),
        ...(!isCustomMode || includeEmailField ? [{ id: 'email', label: 'Email', required: true }] : []),
        { id: 'hosted_by', label: 'Hosted By', required: false },
        ...customFields,
      ],
      createdAt: activeIdx !== null ? forms[activeIdx].createdAt : new Date().toISOString(),
    };
    const newForms = activeIdx !== null
      ? forms.map((f, i) => i === activeIdx ? config : f)
      : [...forms, config];
    localStorage.setItem(FORMS_LIST_KEY(event.id), JSON.stringify(newForms));
    setForms(newForms);
    const newIdx = activeIdx !== null ? activeIdx : newForms.length - 1;
    setActiveIdx(newIdx);
    setPanelView('detail');
    api.savePortalForm(slug, config);
  }

  const FIELD_TYPES = [
    { type: 'text',      label: 'Short Answer', icon: <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/></svg> },
    { type: 'paragraph', label: 'Paragraph',    icon: <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="3" y1="14" x2="21" y2="14"/><line x1="3" y1="18" x2="15" y2="18"/></svg> },
    { type: 'number',    label: 'Number',       icon: <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/></svg> },
    { type: 'phone',     label: 'Phone',        icon: <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.38 2 2 0 0 1 3.6 1h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.37a16 16 0 0 0 5.45 5.45l.87-.87a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg> },
    { type: 'radio',     label: 'Multiple Choice', icon: <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg> },
    { type: 'checkbox',  label: 'Checkboxes',   icon: <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg> },
    { type: 'select',    label: 'Dropdown',     icon: <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><polyline points="8 10 12 14 16 10"/></svg> },
    { type: 'date',      label: 'Date',         icon: <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg> },
  ];

  const needsOptions = (t: string) => ['radio', 'checkbox', 'select'].includes(t);

  function commitAddField() {
    const label = newFieldLabel.trim();
    if (!label) return;
    const options = needsOptions(newFieldType) ? newFieldOptions.filter(o => o.trim()) : undefined;
    setCustomFields(p => [...p, { id: `cf_${Date.now()}`, label, required: false, type: newFieldType, ...(options ? { options } : {}) }]);
    setNewFieldLabel('');
    setNewFieldType('text');
    setNewFieldOptions(['Yes', 'No']);
    setNewOptionDraft('');
    setAddingField(false);
  }

  // ── List view ──
  if (panelView === 'list') {
    return (
      <div className="space-y-5">
        {onClose && (
          <button type="button" onClick={onClose}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            All Forms
          </button>
        )}
        {forms.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Your Forms</p>
            {forms.map((f, i) => (
              <button key={i} type="button"
                onClick={() => { setActiveIdx(i); setShowingResponses(false); setResponses(null); setPanelView('detail'); }}
                className="w-full text-left bg-white border-2 border-gray-100 rounded-xl p-4 hover:border-gray-300 transition-colors">
                <p className="font-semibold text-gray-900 text-sm">{f.formName || 'Untitled Form'}</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {f.fields.filter(x => x.id !== 'hosted_by').length} fields · Created {new Date(f.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </p>
              </button>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Templates</p>

          {/* Public Intake Form template */}
          <div className="bg-white border-2 border-gray-100 rounded-xl overflow-hidden">
            <div className="flex items-stretch">
              <div className="flex-1 p-4 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-gray-900 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="3"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/>
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 text-sm mb-0.5">Public Intake Form</p>
                  <p className="text-xs text-gray-400 leading-snug">Pre-filled with event info and standard name + email fields.</p>
                </div>
              </div>
              <div className="border-l border-gray-100 flex-shrink-0 flex flex-col">
                <button type="button" onClick={() => openBuilder(null)} title="Create new form"
                  className="flex-1 px-3 flex items-center justify-center text-gray-300 hover:text-gray-700 hover:bg-gray-50 transition-colors border-b border-gray-100">
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                </button>
                <button type="button" onClick={() => openEditTemplate('public-intake')} title="Edit template"
                  className="flex-1 px-3 flex items-center justify-center text-gray-300 hover:text-gray-600 hover:bg-gray-50 transition-colors">
                  <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
              </div>
            </div>
          </div>

          {/* Custom Form template */}
          <div className="bg-white border-2 border-gray-100 rounded-xl overflow-hidden">
            <div className="flex items-stretch">
              <div className="flex-1 p-4 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-gray-200 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-600">
                    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 text-sm mb-0.5">Custom Form</p>
                  <p className="text-xs text-gray-400 leading-snug">Blank form — add only what you need. All fields optional and removable.</p>
                </div>
              </div>
              <div className="border-l border-gray-100 flex-shrink-0 flex flex-col">
                <button type="button" onClick={() => openCustomBuilder()} title="Create new form"
                  className="flex-1 px-3 flex items-center justify-center text-gray-300 hover:text-gray-700 hover:bg-gray-50 transition-colors border-b border-gray-100">
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                </button>
                <button type="button" onClick={() => openEditTemplate('custom')} title="Edit template"
                  className="flex-1 px-3 flex items-center justify-center text-gray-300 hover:text-gray-600 hover:bg-gray-50 transition-colors">
                  <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Detail view ──
  if (panelView === 'detail' && activeIdx !== null) {
    const savedForm = forms[activeIdx];
    const link = getFormLink(savedForm);
    const visibleFields = savedForm.fields.filter(f => f.id !== 'hosted_by');

    if (showingResponses) {
      return (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setShowingResponses(false)}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
              Back
            </button>
            <span className="text-xs text-gray-400">{loadingResponses ? '…' : `${responses?.length ?? 0} ${(responses?.length ?? 0) === 1 ? 'response' : 'responses'}`}</span>
          </div>
          {loadingResponses ? (
            <div className="flex justify-center py-12">
              <div className="w-5 h-5 border-2 border-gray-300 border-t-gray-900 rounded-full animate-spin" />
            </div>
          ) : (responses ?? []).length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
              <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
              </div>
              <p className="text-sm text-gray-500">No responses yet.<br />Share your invite link to get signups.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {(responses ?? []).map((r, i) => (
                <div key={i} className="bg-gray-50 rounded-xl border border-gray-100 p-4 space-y-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-gray-400">#{(responses ?? []).length - i}</span>
                    <span className="text-xs text-gray-400">
                      {r.submitted_at ? new Date(r.submitted_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}
                    </span>
                  </div>
                  {visibleFields.map(f => {
                    const val = r[f.id];
                    if (!val) return null;
                    const display = val.includes('||') ? val.split('||').join(', ') : val;
                    return (
                      <div key={f.id}>
                        <p className="text-xs text-gray-400">{f.label}</p>
                        <p className="text-sm text-gray-800 font-medium">{display}</p>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <button type="button" onClick={() => setPanelView('list')}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          All Forms
        </button>

        <div className="bg-gray-50 border border-gray-100 rounded-xl p-4 flex items-start gap-3">
          <div className="w-6 h-6 rounded-full bg-gray-900 flex items-center justify-center flex-shrink-0 mt-0.5">
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
          <div>
            <p className="font-semibold text-gray-900 text-sm">{savedForm.formName || 'Your form'} is live</p>
            <p className="text-xs text-gray-600 mt-0.5">Hosted by {savedForm.hostedBy || 'you'} · Share the link below.</p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Invite Link</label>
          <div className="flex gap-2">
            <div className="flex-1 px-3 py-2.5 bg-gray-50 border rounded-lg text-sm text-gray-700 truncate font-mono">{link}</div>
            <button type="button" onClick={() => { navigator.clipboard.writeText(link).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
              className={`flex-shrink-0 px-4 py-2.5 rounded-lg border-2 text-sm font-semibold transition-colors ${copied ? 'border-gray-900 text-gray-900 bg-gray-50' : 'border-gray-900 hover:bg-gray-50'}`}>
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Form Fields</label>
          <div className="space-y-2">
            {savedForm.fields.map(f => (
              <div key={f.id} className="flex items-center justify-between px-3 py-2.5 bg-gray-50 rounded-lg border border-gray-100">
                <span className="text-sm text-gray-800">{f.label}</span>
                {f.required
                  ? <span className="text-xs text-gray-400">Required</span>
                  : <span className="text-xs text-gray-300">Optional</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => openBuilder(activeIdx)}
            className="flex-1 py-2.5 border rounded-lg text-sm hover:bg-gray-50 transition-colors">Edit Form</button>
          <button type="button" onClick={async () => {
            setShowingResponses(true);
            setLoadingResponses(true);
            setResponses(null);
            const slug = toSlug(savedForm.formName || event.name || 'form');
            const data = await api.getPortalFormResponses(slug);
            setResponses(data);
            setLoadingResponses(false);
          }}
            className="flex-1 py-2.5 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50 transition-colors">
            View Responses
          </button>
        </div>
      </div>
    );
  }

  // ── Builder view — Step 1: Fields ──
  if (builderStep === 'fields') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => { if (isEditingTemplate) { setIsEditingTemplate(false); setEditingTemplateType(null); } setPanelView(activeIdx !== null ? 'detail' : 'list'); }}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            {isEditingTemplate ? 'Cancel' : activeIdx !== null ? 'Back to Form' : 'All Forms'}
          </button>
          {isEditingTemplate && (
            <span className="text-xs font-semibold text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">Editing Template</span>
          )}
        </div>
        <p className="text-sm text-gray-500">{isEditingTemplate ? 'Changes here will apply to all future forms created from this template.' : 'Build the form people will fill out to request an invite.'}</p>

        {/* Template Name + Template Description — only in template-edit mode */}
        {isEditingTemplate && (
          <>
            <div>
              <label className="block text-sm font-medium mb-1">Template Name</label>
              <input
                type="text"
                value={templateName}
                onChange={e => setTemplateName(e.target.value)}
                placeholder="e.g. Public Intake Form"
                className="w-full px-4 py-2.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Template Description</label>
              <textarea
                value={templateDescription}
                onChange={e => setTemplateDescription(e.target.value)}
                rows={2}
                placeholder="Describe what this template is for…"
                className="w-full px-4 py-2.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent resize-none"
              />
            </div>
          </>
        )}

        {/* Form Name */}
        <div>
          <label className="block text-sm font-medium mb-1">Form Name</label>
          <input
            type="text"
            value={formName}
            onChange={e => setFormName(e.target.value)}
            placeholder="e.g. RSVP for Summer Market"
            className="w-full px-4 py-2.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
          />
        </div>

        {/* Hosted By */}
        <div>
          <label className="block text-sm font-medium mb-1">Hosted By</label>
          <input
            type="text"
            value={hostedBy}
            onChange={e => { setHostedBy(e.target.value); setConfirmationSignature(e.target.value ? `Hosted by ${e.target.value}` : ''); }}
            placeholder="Your name or organization"
            className="w-full px-4 py-2.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
          />
        </div>

        {/* Form Description */}
        <div>
          <label className="block text-sm font-medium mb-1">Form Description</label>
          <textarea
            value={formDescription}
            onChange={e => setFormDescription(e.target.value)}
            rows={2}
            placeholder="A short description shown at the top of the form…"
            className="w-full px-4 py-2.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent resize-none"
          />
        </div>

        {/* Default Fields */}
        {(!isCustomMode || includeNameField || includeEmailField) && (
          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Default Fields</label>
            <div className="space-y-2">
              {/* Name field */}
              {(!isCustomMode || includeNameField) && (
                <div className="flex items-center gap-2 px-3 py-2.5 bg-gray-50 rounded-lg border border-gray-100">
                  {editingNameLabel ? (
                    <input
                      ref={nameLabelRef}
                      autoFocus
                      type="text"
                      value={nameFieldLabel}
                      onChange={e => setNameFieldLabel(e.target.value)}
                      onBlur={() => setEditingNameLabel(false)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') setEditingNameLabel(false); }}
                      className="flex-1 text-sm bg-white border rounded px-2 py-0.5 focus:ring-1 focus:ring-[#42a746] focus:border-transparent"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingNameLabel(true)}
                      className="flex-1 text-left text-sm text-gray-800 flex items-center gap-1.5 group"
                      title="Click to rename"
                    >
                      {nameFieldLabel}
                      <Pencil className="w-3 h-3 text-gray-300 group-hover:text-gray-500 transition-colors" />
                    </button>
                  )}
                  <span className="text-xs text-gray-300 flex-shrink-0">Optional</span>
                  {isCustomMode && (
                    <button type="button" onClick={() => setIncludeNameField(false)} className="text-gray-300 hover:text-red-400 transition-colors flex-shrink-0" title="Remove field">
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                    </button>
                  )}
                </div>
              )}

              {/* Email field */}
              {(!isCustomMode || includeEmailField) && (
                <div className="flex items-center justify-between px-3 py-2.5 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="text-sm text-gray-800">Email</span>
                  <div className="flex items-center gap-2">
                    {!isCustomMode && (
                      <span className="text-xs text-gray-400 flex items-center gap-1">
                        <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                        Required
                      </span>
                    )}
                    {isCustomMode && <span className="text-xs text-gray-300">Optional</span>}
                    {isCustomMode && (
                      <button type="button" onClick={() => setIncludeEmailField(false)} className="text-gray-300 hover:text-red-400 transition-colors flex-shrink-0" title="Remove field">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Custom questions */}
        <div>
          <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Custom Questions</label>

          {/* Existing fields */}
          <div className="space-y-2 mb-3">
            {customFields.length === 0 && !addingField && (
              <p className="text-sm text-gray-400 italic px-1">No custom questions yet.</p>
            )}
            {customFields.map((f, i) => {
              const typeMeta = FIELD_TYPES.find(t => t.type === f.type);
              const isEditing = editingFieldIdx === i;

              if (isEditing) {
                return (
                  <div key={f.id} className="border-2 border-gray-900 rounded-xl p-4 space-y-4">
                    {/* Type picker */}
                    <div>
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Field Type</p>
                      <div className="grid grid-cols-4 gap-1.5">
                        {FIELD_TYPES.map(ft => (
                          <button key={ft.type} type="button" onClick={() => setEditFieldType(ft.type)}
                            className={`flex flex-col items-center gap-1 px-1 py-2 rounded-lg border text-center transition-colors ${editFieldType === ft.type ? 'border-gray-900 bg-gray-50 text-gray-900' : 'border-gray-100 text-gray-400 hover:border-gray-300 hover:text-gray-600'}`}>
                            {ft.icon}
                            <span className="text-[10px] leading-tight font-medium">{ft.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    {/* Label */}
                    <div>
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Question</p>
                      <input autoFocus type="text" value={editFieldLabel}
                        onChange={e => setEditFieldLabel(e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
                      />
                    </div>
                    {/* Options (for radio / checkbox / select) */}
                    {needsOptions(editFieldType) && (
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Options</p>
                        <div className="space-y-1.5 mb-2">
                          {editFieldOptions.map((opt, oi) => (
                            <div key={oi} className="flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-gray-300 flex-shrink-0" />
                              <span className="flex-1 text-sm text-gray-700">{opt}</span>
                              <button type="button" onClick={() => setEditFieldOptions(p => p.filter((_, idx) => idx !== oi))}
                                className="text-gray-300 hover:text-red-500 transition-colors leading-none text-base font-bold">×</button>
                            </div>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <input type="text" value={editOptionDraft}
                            onChange={e => setEditOptionDraft(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const v = editOptionDraft.trim(); if (v) { setEditFieldOptions(p => [...p, v]); setEditOptionDraft(''); } } }}
                            placeholder="Add option…"
                            className="flex-1 px-3 py-1.5 border rounded-lg text-sm focus:ring-1 focus:ring-[#42a746] focus:border-transparent"
                          />
                          <button type="button"
                            onClick={() => { const v = editOptionDraft.trim(); if (v) { setEditFieldOptions(p => [...p, v]); setEditOptionDraft(''); } }}
                            className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-semibold hover:bg-gray-50 transition-colors">Add</button>
                        </div>
                      </div>
                    )}
                    {/* Actions */}
                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={() => setEditingFieldIdx(null)}
                        className="flex-1 py-2 border rounded-lg text-sm hover:bg-gray-50 transition-colors">Cancel</button>
                      <button type="button" disabled={!editFieldLabel.trim()}
                        onClick={() => {
                          const options = needsOptions(editFieldType) ? editFieldOptions.filter(o => o.trim()) : undefined;
                          setCustomFields(p => p.map((cf, ci) => ci === i ? { ...cf, label: editFieldLabel, type: editFieldType, ...(options ? { options } : { options: undefined }) } : cf));
                          setEditingFieldIdx(null);
                        }}
                        className="flex-1 py-2 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50 transition-colors disabled:opacity-40">
                        Save Changes
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={f.id} className="flex items-center gap-2 px-3 py-2.5 bg-white border rounded-lg">
                  {customFields.length >= 2 && (
                    <div className="flex flex-col flex-shrink-0">
                      <button type="button" disabled={i === 0}
                        onClick={() => setCustomFields(p => { const a = [...p]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return a; })}
                        className="p-1.5 text-gray-400 hover:text-gray-700 disabled:opacity-20 disabled:cursor-not-allowed transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15"/></svg>
                      </button>
                      <button type="button" disabled={i === customFields.length - 1}
                        onClick={() => setCustomFields(p => { const a = [...p]; [a[i], a[i + 1]] = [a[i + 1], a[i]]; return a; })}
                        className="p-1.5 text-gray-400 hover:text-gray-700 disabled:opacity-20 disabled:cursor-not-allowed transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                      </button>
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <span className="text-sm text-gray-800">{f.label}</span>
                    <span className="ml-2 text-xs text-gray-400">{typeMeta?.label ?? 'Short Answer'}</span>
                    {f.options && f.options.length > 0 && (
                      <p className="text-xs text-gray-400 mt-0.5 truncate">{f.options.join(' · ')}</p>
                    )}
                  </div>
                  <button type="button"
                    onClick={() => { setEditFieldLabel(f.label); setEditFieldType(f.type ?? 'text'); setEditFieldOptions(f.options ? [...f.options] : []); setEditOptionDraft(''); setEditingFieldIdx(i); setAddingField(false); }}
                    className="text-gray-300 hover:text-gray-700 transition-colors flex-shrink-0 p-1" title="Edit question">
                    <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  </button>
                  <button type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined' && localStorage.getItem(DELETE_PREF_KEY) === 'true') {
                        setCustomFields(p => p.filter((_, idx) => idx !== i));
                      } else {
                        setPendingDeleteField({ idx: i, label: f.label });
                      }
                    }}
                    className="text-gray-300 hover:text-red-500 transition-colors text-base leading-none font-bold flex-shrink-0">×</button>
                </div>
              );
            })}
          </div>

          {/* Add question form */}
          {addingField ? (
            <div className="border-2 border-gray-900 rounded-xl p-4 space-y-4">

              {/* Type picker */}
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Field Type</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {FIELD_TYPES.map(ft => (
                    <button
                      key={ft.type}
                      type="button"
                      onClick={() => setNewFieldType(ft.type)}
                      className={`flex flex-col items-center gap-1 px-1 py-2 rounded-lg border text-center transition-colors ${newFieldType === ft.type ? 'border-gray-900 bg-gray-50 text-gray-900' : 'border-gray-100 text-gray-400 hover:border-gray-300 hover:text-gray-600'}`}
                    >
                      {ft.icon}
                      <span className="text-[10px] leading-tight font-medium">{ft.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Label */}
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Question</p>
                <input
                  autoFocus
                  type="text"
                  value={newFieldLabel}
                  onChange={e => setNewFieldLabel(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !needsOptions(newFieldType)) { e.preventDefault(); commitAddField(); } }}
                  placeholder="e.g. Dietary restrictions"
                  className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
                />
              </div>

              {/* Options (for radio / checkbox / select) */}
              {needsOptions(newFieldType) && (
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Options</p>
                  <div className="space-y-1.5 mb-2">
                    {newFieldOptions.map((opt, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-300 flex-shrink-0" />
                        <span className="flex-1 text-sm text-gray-700">{opt}</span>
                        <button type="button" onClick={() => setNewFieldOptions(p => p.filter((_, idx) => idx !== i))}
                          className="text-gray-300 hover:text-red-500 transition-colors leading-none text-base font-bold">×</button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newOptionDraft}
                      onChange={e => setNewOptionDraft(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const v = newOptionDraft.trim();
                          if (v) { setNewFieldOptions(p => [...p, v]); setNewOptionDraft(''); }
                        }
                      }}
                      placeholder="Add option…"
                      className="flex-1 px-3 py-1.5 border rounded-lg text-sm focus:ring-1 focus:ring-[#42a746] focus:border-transparent"
                    />
                    <button type="button"
                      onClick={() => { const v = newOptionDraft.trim(); if (v) { setNewFieldOptions(p => [...p, v]); setNewOptionDraft(''); } }}
                      className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-semibold hover:bg-gray-50 transition-colors">Add</button>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => { setAddingField(false); setNewFieldLabel(''); setNewFieldType('text'); setNewFieldOptions(['Yes', 'No']); setNewOptionDraft(''); }}
                  className="flex-1 py-2 border rounded-lg text-sm hover:bg-gray-50 transition-colors">Cancel</button>
                <button type="button" onClick={commitAddField} disabled={!newFieldLabel.trim()}
                  className="flex-1 py-2 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50 transition-colors disabled:opacity-40">
                  Add Question
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setAddingField(true)}
              className="w-full py-2.5 border-2 border-dashed border-gray-200 rounded-lg text-sm text-gray-400 hover:border-gray-400 hover:text-gray-600 transition-colors">
              + Add Question
            </button>
          )}
        </div>

        {/* Submit button text */}
        <div>
          <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Submit Button Text</label>
          <input
            type="text"
            value={submitButtonText}
            onChange={e => setSubmitButtonText(e.target.value)}
            placeholder="Request Invite"
            className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-[#42a746] focus:border-transparent text-sm"
          />
        </div>

        {/* Next / Save */}
        <div className="flex gap-3 pt-2">
          {isEditingTemplate && (
            <button type="button" onClick={saveTemplate}
              className="flex-1 bg-gray-900 text-white font-semibold py-3 rounded-lg hover:bg-gray-700 transition-colors duration-300">
              Save Template
            </button>
          )}
          <button type="button" onClick={() => setBuilderStep('confirmation')}
            className="flex-1 bg-white text-gray-900 font-semibold py-3 rounded-lg shadow-lg hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900 flex items-center justify-center gap-2">
            {isEditingTemplate ? 'Edit Confirmation' : 'Next, Confirmation Message'}
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>
        </div>

        {pendingDeleteField && (
          <DeleteConfirmPopup
            itemName={pendingDeleteField.label}
            onConfirm={() => { setCustomFields(p => p.filter((_, idx) => idx !== pendingDeleteField.idx)); setPendingDeleteField(null); }}
            onCancel={() => setPendingDeleteField(null)}
          />
        )}
      </div>
    );
  }

  // ── Builder view — Step 2: Confirmation Page ──
  return (
    <div className="space-y-5">
      {/* Back */}
      <button type="button" onClick={() => setBuilderStep('fields')}
        className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
        Back to Form Fields
      </button>

      <div>
        <h3 className="text-base font-semibold mb-1">Confirmation Page</h3>
        <p className="text-sm text-gray-500">What guests see after they submit. All fields are editable.</p>
      </div>

      {/* Header */}
      <div>
        <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Header</label>
        <input
          autoFocus
          type="text"
          value={confirmationHeader}
          onChange={e => setConfirmationHeader(e.target.value)}
          placeholder="You're on the list!"
          className="w-full px-4 py-2.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
        />
      </div>

      {/* Subheader */}
      <div>
        <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Subheader</label>
        <textarea
          value={confirmationSubheader}
          onChange={e => setConfirmationSubheader(e.target.value)}
          rows={3}
          placeholder="Thank you for your interest! We'll be in touch soon."
          className="w-full px-4 py-3 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent resize-none"
        />
      </div>

      {/* Signature */}
      <div>
        <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Signature</label>
        {isCustomMode ? (
          <input
            type="text"
            value={confirmationSignature}
            onChange={e => setConfirmationSignature(e.target.value)}
            placeholder="e.g. Hosted by Jane"
            className="w-full px-4 py-2.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
          />
        ) : (
          <div className="px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-lg text-sm text-gray-600">
            {confirmationSignature || `Hosted by ${hostedBy || 'you'}`}
          </div>
        )}
      </div>

      {/* Save */}
      <div className="flex gap-3 pt-2">
        <button type="button" onClick={() => setBuilderStep('fields')}
          className="flex-1 py-3 border rounded-lg text-sm hover:bg-gray-50 transition-colors">Back</button>
        <button type="button" onClick={isEditingTemplate ? saveTemplate : saveForm}
          className="flex-1 bg-white text-gray-900 font-semibold py-3 rounded-lg shadow-lg hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900">
          {isEditingTemplate ? 'Save Template' : activeIdx !== null ? 'Save Changes' : 'Create Form'}
        </button>
      </div>
    </div>
  );
}

// ─── New Event Modal ──────────────────────────────────────────────────────────

function NewEventModal({ onClose, onSave, existingEvent, sharedCategories, sharedTags, customCategories, customTags, onAddCategory, onDeleteCategory, onAddTag, onDeleteTag, tagsByCategory }: {
  onClose: () => void;
  onSave: (evt: Omit<PortalEvent, 'id' | 'created_at'>) => void;
  existingEvent?: PortalEvent;
  sharedCategories: string[];
  sharedTags: string[];
  customCategories: string[];
  customTags: string[];
  onAddCategory: (v: string) => void;
  onDeleteCategory: (v: string) => void;
  onAddTag: (v: string) => void;
  onDeleteTag: (v: string) => void;
  tagsByCategory: Record<string, string[]>;
}) {
  const [form, setForm] = useState<EventFormData>({
    name: existingEvent?.name || '',
    address: existingEvent?.address || '',
    city: existingEvent?.city || '',
    state: existingEvent?.state || '',
    date: existingEvent?.date || '',
    end_date: existingEvent?.end_date || '',
    recurring: 'none',
    recurInterval: 1,
    recurFreq: 'week',
    category: existingEvent?.category || '',
    tags: existingEvent?.tags || [],
  });
  const [saving, setSaving] = useState(false);
  const [showFormCategoryInput, setShowFormCategoryInput] = useState(false);
  const [showFormTagInput, setShowFormTagInput] = useState(false);
  const [newFormCategoryInput, setNewFormCategoryInput] = useState('');
  const [newFormTagInput, setNewFormTagInput] = useState('');

  function toggleTag(tag: string) {
    setForm(f => ({
      ...f,
      tags: f.tags.includes(tag) ? f.tags.filter(t => t !== tag) : [...f.tags, tag],
    }));
  }

  const availableTagsForForm = (() => {
    const base = form.category && tagsByCategory[form.category]
      ? tagsByCategory[form.category]
      : [...sharedTags];
    return Array.from(new Set([...base, ...customTags]));
  })();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    onSave({
      name: form.name,
      address: form.address,
      city: form.city,
      state: form.state,
      date: form.date,
      end_date: form.end_date || undefined,
      recurring: form.recurring === 'custom'
        ? `Every ${form.recurInterval} ${form.recurFreq}${form.recurInterval !== 1 ? 's' : ''}`
        : form.recurring,
      category: form.category || undefined,
      tags: form.tags.length > 0 ? form.tags : undefined,
    });
    setSaving(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white h-full shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 flex-shrink-0">
          <h2 className="text-lg font-bold">{existingEvent ? 'Edit Event' : 'New Event'}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          <form onSubmit={handleSubmit} className="space-y-5">

            {/* Address */}
            <div>
              <label className="block text-sm font-medium mb-1">Address</label>
              <RadarAddressInput
                value={form.address}
                onChange={(raw) => setForm(f => ({ ...f, address: raw }))}
                onSelect={(result) => {
                  const cityStr = result.city ? `${result.city}${result.stateCode ? `, ${result.stateCode}` : ''}` : '';
                  setForm(f => ({
                    ...f,
                    address: result.formattedAddress,
                    name: f.name || result.placeLabel || '',
                    city: cityStr || f.city,
                    state: result.stateCode || f.state,
                  }));
                }}
                placeholder="Enter name or address to search"
              />
            </div>

            {/* Name */}
            <div>
              <label className="block text-sm font-medium mb-1">Name</label>
              <input type="text" value={form.name}
                onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
                placeholder="Event or venue name" />
            </div>

            {/* City */}
            <div>
              <label className="block text-sm font-medium mb-1">City</label>
              <input type="text" value={form.city}
                onChange={(e) => setForm(f => ({ ...f, city: e.target.value }))}
                className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-[#42a746] focus:border-transparent"
                placeholder="e.g. St. Pete, FL" />
            </div>

            {/* Category + Tags */}
            <div className="flex gap-3">
              <div className="flex-1 flex flex-col gap-2">
                <label className="block text-sm font-medium">Category</label>
                <DeletableSelect
                  value={form.category}
                  onChange={(v) => setForm(f => ({ ...f, category: v, tags: [] }))}
                  defaultLabel="Select…"
                  defaultValue=""
                  options={sharedCategories.map(c => ({ value: c, label: c, deletable: customCategories.includes(c) }))}
                  onDelete={(v) => { onDeleteCategory(v); if (form.category === v) setForm(f => ({ ...f, category: '', tags: [] })); }}
                  addNewLabel="+ Add new…"
                  onAddNew={() => setShowFormCategoryInput(true)}
                  className="w-full"
                />
                {showFormCategoryInput && (
                  <div className="flex gap-2">
                    <input type="text" value={newFormCategoryInput} onChange={e => setNewFormCategoryInput(e.target.value)}
                      placeholder="e.g. Charity"
                      className="flex-1 px-3 py-1.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent" />
                    <button type="button" onClick={() => {
                      const v = newFormCategoryInput.trim();
                      if (v) { onAddCategory(v); setForm(f => ({ ...f, category: v, tags: [] })); setNewFormCategoryInput(''); }
                      setShowFormCategoryInput(false);
                    }} className="px-3 py-1.5 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50">Add</button>
                    <button type="button" onClick={() => { setShowFormCategoryInput(false); setNewFormCategoryInput(''); }}
                      className="px-2 py-1.5 text-sm text-gray-400 hover:text-gray-600">✕</button>
                  </div>
                )}
              </div>

              <div className="flex-1 flex flex-col gap-2">
                <label className="block text-sm font-medium">Tags</label>
                <DeletableSelect
                  value=""
                  onChange={(v) => { if (v) toggleTag(v); }}
                  defaultLabel="Select…"
                  defaultValue=""
                  options={availableTagsForForm.filter(t => !form.tags.includes(t)).map(t => ({ value: t, label: t, deletable: customTags.includes(t) }))}
                  optionGroups={(() => {
                    const cat = form.category;
                    const suggested = cat && tagsByCategory[cat] ? tagsByCategory[cat] : [];
                    const available = availableTagsForForm.filter(t => !form.tags.includes(t));
                    if (!suggested.length) return undefined;
                    const suggestedOpts = available.filter(t => suggested.includes(t)).map(t => ({ value: t, label: t, deletable: customTags.includes(t) }));
                    const otherOpts = available.filter(t => !suggested.includes(t)).map(t => ({ value: t, label: t, deletable: customTags.includes(t) }));
                    return [
                      { label: `Suggested for ${cat}`, options: suggestedOpts },
                      { label: 'All Tags', options: otherOpts },
                    ];
                  })()}
                  onDelete={(v) => { onDeleteTag(v); if (form.tags.includes(v)) toggleTag(v); }}
                  addNewLabel="+ Add new tag…"
                  onAddNew={() => setShowFormTagInput(true)}
                  className="w-full"
                />
                {showFormTagInput && (
                  <div className="flex gap-2">
                    <input type="text" value={newFormTagInput} onChange={e => setNewFormTagInput(e.target.value)}
                      placeholder="e.g. Outdoor"
                      className="flex-1 px-3 py-1.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent" />
                    <button type="button" onClick={() => {
                      const v = newFormTagInput.trim();
                      if (v) { onAddTag(v); toggleTag(v); setNewFormTagInput(''); }
                      setShowFormTagInput(false);
                    }} className="px-3 py-1.5 border-2 border-gray-900 rounded-lg text-sm font-semibold hover:bg-gray-50">Add</button>
                    <button type="button" onClick={() => { setShowFormTagInput(false); setNewFormTagInput(''); }}
                      className="px-3 py-1.5 text-sm text-gray-400 hover:text-gray-600">✕</button>
                  </div>
                )}
                {form.tags.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {form.tags.map(tag => (
                      <button key={tag} type="button" onClick={() => toggleTag(tag)}
                        className="px-3 py-1 rounded-full text-xs border border-gray-900 bg-gray-100 font-semibold flex items-center gap-1 hover:bg-red-50 hover:border-red-300 transition-colors">
                        {tag} <span className="text-gray-400">×</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Date + Recurring */}
            <div className="flex gap-3">
              <div className="flex-1">
                <label className="block text-sm font-medium mb-1">Date</label>
                <DateRangePicker
                  startDate={form.date}
                  endDate={form.end_date}
                  onChange={(start, end) => setForm(f => ({ ...f, date: start, end_date: end }))}
                />
              </div>
              <div className="flex-1">
                <label className="block text-sm font-medium mb-1">Recurring</label>
                <select value={form.recurring}
                  onChange={(e) => setForm(f => ({ ...f, recurring: e.target.value as EventFormData['recurring'] }))}
                  className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-[#42a746] focus:border-transparent">
                  <option value="none">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly on {form.date ? new Date(form.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long' }) : 'same day'}</option>
                  <option value="monthly">Monthly</option>
                  <option value="annually">Annually</option>
                  <option value="weekdays">Every weekday (Mon–Fri)</option>
                  <option value="custom">Custom…</option>
                </select>
              </div>
            </div>

            {form.recurring === 'custom' && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-600 whitespace-nowrap">Every</span>
                <input type="number" min={1} max={99} value={form.recurInterval}
                  onChange={(e) => setForm(f => ({ ...f, recurInterval: Math.max(1, parseInt(e.target.value) || 1) }))}
                  className="w-16 px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent text-center" />
                <select value={form.recurFreq}
                  onChange={(e) => setForm(f => ({ ...f, recurFreq: e.target.value as EventFormData['recurFreq'] }))}
                  className="flex-1 px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent">
                  <option value="day">{form.recurInterval === 1 ? 'Day' : 'Days'}</option>
                  <option value="week">{form.recurInterval === 1 ? 'Week' : 'Weeks'}</option>
                  <option value="month">{form.recurInterval === 1 ? 'Month' : 'Months'}</option>
                  <option value="year">{form.recurInterval === 1 ? 'Year' : 'Years'}</option>
                </select>
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={onClose}
                className="flex-1 py-3 border rounded-lg text-sm hover:bg-gray-50 transition-colors">Cancel</button>
              <button type="submit" disabled={saving}
                className="flex-1 bg-white text-gray-900 font-semibold py-3 rounded-lg shadow-lg hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900 disabled:opacity-50">
                {saving ? 'Saving...' : existingEvent ? 'Save Changes' : 'Save Event'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
