'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { api, User, PortalEvent, RsvpFormConfig, GoogleFormSummary } from '@/lib/api';
import ProfilePanel from '@/components/ProfilePanel';
import IntegrationsPanel from '@/components/IntegrationsPanel';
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

// A response table's organizational layer: custom columns + per-row/column color
// tags. Lives client-side only (localStorage) for now — see [[project-google-forms-integration]]
// style note: backend persistence is a deliberate follow-up once the UI is settled.
interface ResponseTableCustomization {
  customColumns: { id: string; label: string }[];
  cellOverrides: Record<string, Record<string, string>>; // rowId -> customColumnId -> value
  rowColors: Record<string, string>;   // rowId -> hex color
  columnColors: Record<string, string>; // fieldId or customColumnId -> hex color
}

// A user-curated subset of a form/list's responses, spun off into its own independent,
// frozen list — editing it never affects the source form's live responses.
interface SavedList extends ResponseTableCustomization {
  id: string;
  name: string;
  sourceSlug: string;
  sourceFormName: string;
  createdAt: string;
  fields: { id: string; label: string }[];
  responses: Record<string, string>[];
}

// ─── Constants ───────────────────────────────────────────────────────────────

const STORAGE_KEY = (uid: string) => `lokeet_portal_events_${uid}`;
const CUSTOM_CATS_KEY = (uid: string) => `lokeet_portal_categories_${uid}`;
const CUSTOM_TAGS_KEY = (uid: string) => `lokeet_portal_tags_${uid}`;
const DELETE_PREF_KEY = 'lokeet_skip_delete_confirm';
const RESPONSE_TABLE_KEY = (slug: string) => `lokeet_response_table_${slug}`;
const SAVED_LISTS_KEY = 'lokeet_response_lists';
const TAG_COLORS = ['#ef4444', '#f97316', '#eab308', '#42a746', '#3b82f6', '#8b5cf6', '#ec4899'];

const EMPTY_CUSTOMIZATION: ResponseTableCustomization = { customColumns: [], cellOverrides: {}, rowColors: {}, columnColors: {} };

function loadResponseTableCustomization(slug: string): ResponseTableCustomization {
  try {
    const raw = localStorage.getItem(RESPONSE_TABLE_KEY(slug));
    return raw ? { ...EMPTY_CUSTOMIZATION, ...JSON.parse(raw) } : { ...EMPTY_CUSTOMIZATION };
  } catch { return { ...EMPTY_CUSTOMIZATION }; }
}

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
  const [showIntegrationsPanel, setShowIntegrationsPanel] = useState(false);
  const [events, setEvents] = useState<PortalEvent[]>([]);
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<{ id: string; name: string } | null>(null);
  const [showNewEventModal, setShowNewEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<PortalEvent | null>(null);
  const [invitingEvent, setInvitingEvent] = useState<PortalEvent | null>(null);

  const [rightPanel, setRightPanel] = useState<'events' | 'forms' | 'responses'>('events');
  const [portalView, setPortalView] = useState<'list' | 'calendar' | 'map'>('list');
  const [portalCalMonth, setPortalCalMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0,0,0,0); return d; });
  // Filter state
  const [cityFilter, setCityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [customTags, setCustomTags] = useState<string[]>([]);

  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'category'>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [allFormsList, setAllFormsList] = useState<{ eventId: string; eventName: string; slug: string; formName: string }[]>([]);
  const [selectedForm, setSelectedForm] = useState<{ eventId: string; eventName: string; slug: string; formName: string } | null>(null);
  const [formConfig, setFormConfig] = useState<RsvpFormConfig | null>(null);
  const [formResponses, setFormResponses] = useState<Record<string, string>[]>([]);
  const [loadingResponses, setLoadingResponses] = useState(false);

  // Response table organization: custom columns + row/column colors + spun-off lists
  const [savedLists, setSavedLists] = useState<SavedList[]>([]);
  const [activeList, setActiveList] = useState<SavedList | null>(null);
  const [tableCustomization, setTableCustomization] = useState<ResponseTableCustomization>(EMPTY_CUSTOMIZATION);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [showAddColumn, setShowAddColumn] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');
  const [editingCell, setEditingCell] = useState<{ rowId: string; colId: string } | null>(null);
  const [editingCellValue, setEditingCellValue] = useState('');
  const [colorPickerFor, setColorPickerFor] = useState<{ kind: 'row' | 'column'; id: string } | null>(null);
  const [colorPickerStyle, setColorPickerStyle] = useState<React.CSSProperties>({});
  const [expandedCells, setExpandedCells] = useState<Set<string>>(new Set());
  const [showCreateListModal, setShowCreateListModal] = useState(false);
  const [newListName, setNewListName] = useState('');

  const navMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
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

  function handleDeleteEvent(id: string) {
    persistEvents(events.filter(e => e.id !== id));
  }

  async function handleLogout() {
    await api.logout();
    router.push('/');
  }

  // Derived option lists
  const dynamicCategories = events.map(e => e.category).filter(Boolean) as string[];
  const displayCategories = Array.from(new Set([...dynamicCategories, ...customCategories])).sort();

  const dynamicTags = Array.from(new Set(events.flatMap(e => e.tags || [])));
  const availableTags = Array.from(new Set([...dynamicTags, ...customTags]));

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
          const list = JSON.parse(stored) as RsvpFormConfig[];
          for (const f of list) {
            collected.push({ eventId: evt.id, eventName: evt.name || 'Untitled', slug: toSlug(f.formName || ''), formName: f.formName });
          }
        }
      } catch {}
    }
    setAllFormsList(collected);
  }, [events]);

  // Load spun-off lists once on mount (client-only — see loadResponseTableCustomization note).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_LISTS_KEY);
      setSavedLists(raw ? JSON.parse(raw) : []);
    } catch {}
  }, []);

  function persistSavedLists(lists: SavedList[]) {
    setSavedLists(lists);
    try { localStorage.setItem(SAVED_LISTS_KEY, JSON.stringify(lists)); } catch {}
  }

  async function selectForm(f: { eventId: string; eventName: string; slug: string; formName: string }) {
    setActiveList(null);
    setSelectedForm(f);
    setSelectedRowIds(new Set());
    setTableCustomization(loadResponseTableCustomization(f.slug));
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

  function selectList(list: SavedList) {
    setSelectedForm(null);
    setActiveList(list);
    setSelectedRowIds(new Set());
    setTableCustomization({ customColumns: list.customColumns, cellOverrides: list.cellOverrides, rowColors: list.rowColors, columnColors: list.columnColors });
  }

  // Derived "current view" — either a live form's responses or a frozen saved list,
  // normalized so the table rendering below doesn't need to branch on which one it is.
  const currentFields = activeList ? activeList.fields : (formConfig?.fields.filter(f => f.id !== 'hosted_by') ?? []);
  const currentRows = activeList ? activeList.responses : formResponses;
  const currentTitle = activeList ? activeList.name : selectedForm?.formName;
  const currentSlug = activeList ? activeList.sourceSlug : selectedForm?.slug;

  function persistCustomization(next: ResponseTableCustomization) {
    setTableCustomization(next);
    if (activeList) {
      const updated = { ...activeList, ...next };
      setActiveList(updated);
      persistSavedLists(savedLists.map(l => l.id === updated.id ? updated : l));
    } else if (currentSlug) {
      try { localStorage.setItem(RESPONSE_TABLE_KEY(currentSlug), JSON.stringify(next)); } catch {}
    }
  }

  function addColumn() {
    const label = newColumnName.trim();
    if (!label) return;
    const col = { id: `col_${Date.now()}`, label };
    persistCustomization({ ...tableCustomization, customColumns: [...tableCustomization.customColumns, col] });
    setNewColumnName('');
    setShowAddColumn(false);
  }

  function deleteColumn(colId: string) {
    const { [colId]: _removedColor, ...restColumnColors } = tableCustomization.columnColors;
    const nextCellOverrides: Record<string, Record<string, string>> = {};
    for (const [rowId, cells] of Object.entries(tableCustomization.cellOverrides)) {
      const { [colId]: _removed, ...rest } = cells;
      nextCellOverrides[rowId] = rest;
    }
    persistCustomization({
      ...tableCustomization,
      customColumns: tableCustomization.customColumns.filter(c => c.id !== colId),
      cellOverrides: nextCellOverrides,
      columnColors: restColumnColors,
    });
  }

  function setCellValue(rowId: string, colId: string, value: string) {
    persistCustomization({
      ...tableCustomization,
      cellOverrides: { ...tableCustomization.cellOverrides, [rowId]: { ...tableCustomization.cellOverrides[rowId], [colId]: value } },
    });
  }

  function setRowColor(rowId: string, color: string | null) {
    const next = { ...tableCustomization.rowColors };
    if (color) next[rowId] = color; else delete next[rowId];
    persistCustomization({ ...tableCustomization, rowColors: next });
    setColorPickerFor(null);
  }

  function setColumnColor(colId: string, color: string | null) {
    const next = { ...tableCustomization.columnColors };
    if (color) next[colId] = color; else delete next[colId];
    persistCustomization({ ...tableCustomization, columnColors: next });
    setColorPickerFor(null);
  }

  function toggleRowSelected(rowId: string) {
    setSelectedRowIds(prev => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId); else next.add(rowId);
      return next;
    });
  }

  function createListFromSelected(name: string) {
    const trimmed = name.trim();
    if (!trimmed || selectedRowIds.size === 0) return;
    const selectedRows = currentRows.filter(r => selectedRowIds.has(r.id));
    const filteredCellOverrides: Record<string, Record<string, string>> = {};
    const filteredRowColors: Record<string, string> = {};
    for (const rowId of selectedRowIds) {
      if (tableCustomization.cellOverrides[rowId]) filteredCellOverrides[rowId] = tableCustomization.cellOverrides[rowId];
      if (tableCustomization.rowColors[rowId]) filteredRowColors[rowId] = tableCustomization.rowColors[rowId];
    }
    const list: SavedList = {
      id: `list_${Date.now()}`,
      name: trimmed,
      sourceSlug: currentSlug || '',
      sourceFormName: currentTitle || 'Untitled',
      createdAt: new Date().toISOString(),
      fields: currentFields,
      responses: selectedRows,
      customColumns: tableCustomization.customColumns,
      cellOverrides: filteredCellOverrides,
      rowColors: filteredRowColors,
      columnColors: tableCustomization.columnColors,
    };
    persistSavedLists([list, ...savedLists]);
    setShowCreateListModal(false);
    setNewListName('');
    setSelectedRowIds(new Set());
    selectList(list);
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
                <div ref={navMenuRef} className="relative">
                  <button onClick={() => setShowNavMenu(p => { const next = !p; sessionStorage.setItem('lokeet_nav_open', String(next)); return next; })} className="p-1 hover:bg-gray-100 rounded transition-colors" title="Menu">
                    <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
                    </svg>
                  </button>
                  {showNavMenu && (
                    <div className="absolute right-0 top-full mt-2 w-44 bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-40">
                      <button onClick={() => { setShowProfilePanel(true); setShowNavMenu(false); sessionStorage.setItem('lokeet_nav_open', 'false'); }} className="w-full text-left px-4 py-2 text-sm text-gray-900 hover:bg-gray-50 transition-colors">Profile</button>
                      <button onClick={() => { setShowIntegrationsPanel(true); setShowNavMenu(false); sessionStorage.setItem('lokeet_nav_open', 'false'); }} className="w-full text-left px-4 py-2 text-sm text-gray-900 hover:bg-gray-50 transition-colors">Integrations</button>
                    </div>
                  )}
                </div>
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
            <span className="text-3xl font-bold">{user?.display_name || 'Lokeet'}</span>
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
              <div ref={navMenuRef} className="relative">
                <button onClick={() => setShowNavMenu(p => { const next = !p; sessionStorage.setItem('lokeet_nav_open', String(next)); return next; })} className="p-1 hover:bg-gray-100 rounded transition-colors" title="Menu">
                  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="3" y1="6" x2="21" y2="6"/>
                    <line x1="3" y1="12" x2="21" y2="12"/>
                    <line x1="3" y1="18" x2="21" y2="18"/>
                  </svg>
                </button>
                {showNavMenu && (
                  <div className="absolute right-0 top-full mt-2 w-44 bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-40">
                    <button onClick={() => { setShowProfilePanel(true); setShowNavMenu(false); sessionStorage.setItem('lokeet_nav_open', 'false'); }} className="w-full text-left px-4 py-2 text-sm text-gray-900 hover:bg-gray-50 transition-colors">Profile</button>
                    <button onClick={() => { setShowIntegrationsPanel(true); setShowNavMenu(false); sessionStorage.setItem('lokeet_nav_open', 'false'); }} className="w-full text-left px-4 py-2 text-sm text-gray-900 hover:bg-gray-50 transition-colors">Integrations</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="container mx-auto px-4 py-8">
        <div className="bg-white rounded-lg shadow p-6">
          {/* Events / Forms / Responses toggle */}
          <div className="flex gap-1 mb-5">
            {(['events', 'forms', 'responses'] as const).map(p => (
              <button key={p} onClick={() => setRightPanel(p)}
                className={`px-3 py-1.5 text-sm font-medium rounded-full transition-colors capitalize ${rightPanel === p ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'}`}>
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </button>
            ))}
          </div>

          {rightPanel === 'events' ? (
          /* ── All Events view ── */
          <div>
        {events.length === 0 && (
          <style>{`
            @keyframes border-pulse {
              0%, 100% { border-color: #111827; }
              50% { border-color: #42a746; }
            }
            .new-event-pulse { animation: border-pulse 1.8s ease-in-out infinite; }
          `}</style>
        )}
        {/* All Events heading + count */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-baseline gap-3">
            <h2 className="text-xl font-bold">All Events</h2>
            <span className="text-sm text-gray-500">{events.length} event{events.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="flex items-center gap-3">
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
            <button
              onClick={() => setShowNewEventModal(true)}
              className={`flex-shrink-0 bg-white text-gray-900 font-semibold px-5 py-2 rounded-full hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900 text-sm${events.length === 0 ? ' new-event-pulse' : ''}`}
            >
              + New Event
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
                  </div>
                </div>
              </div>
            ))
          )}
        </div>)}
          </div> /* end All Events */
          ) : rightPanel === 'forms' ? (
                events.length === 0 ? (
                  <div className="text-center py-12">
                    <p className="text-gray-400 text-sm">Add an event to get started with forms.</p>
                  </div>
                ) : (
                  <PublicFormBuilder
                    event={events[0]}
                    displayName={user?.display_name || user?.username || ''}
                    username={user?.username || ''}
                    onViewResponses={(slug, formName) => {
                      const match = allFormsList.find(f => f.slug === slug) ?? { eventId: events[0]?.id || '', eventName: events[0]?.name || '', slug, formName };
                      selectForm(match);
                      setRightPanel('responses');
                    }}
                  />
                )
              ) : (
                /* ── Responses view ── */
                <>
                  {allFormsList.length === 0 && savedLists.length === 0 ? (
                    <div className="text-center py-12">
                      <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3">
                        <Mail className="w-5 h-5 text-gray-400" />
                      </div>
                      <p className="text-gray-500 text-sm">No forms yet.</p>
                      <p className="text-gray-400 text-xs mt-1">Click the mail icon on an event to create a form and collect responses.</p>
                    </div>
                  ) : !selectedForm && !activeList ? (
                    <div className="text-center py-12">
                      <p className="text-gray-400 text-sm">Select a form or list to view responses</p>
                      {allFormsList.length > 0 && (
                        <div className="mt-5">
                          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Your Forms</p>
                          <div className="flex flex-wrap gap-2 justify-center">
                            {allFormsList.map(f => (
                              <button key={f.slug} onClick={() => selectForm(f)}
                                className="px-3 py-1.5 text-sm border-2 border-gray-200 rounded-full hover:border-gray-900 transition-colors">
                                {f.formName}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {savedLists.length > 0 && (
                        <div className="mt-5">
                          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Your Lists</p>
                          <div className="flex flex-wrap gap-2 justify-center">
                            {savedLists.map(l => (
                              <div key={l.id} className="flex items-center gap-1 pl-3 pr-1.5 py-1.5 text-sm border-2 border-gray-200 rounded-full hover:border-gray-900 transition-colors">
                                <button onClick={() => selectList(l)}>{l.name}</button>
                                <button onClick={() => persistSavedLists(savedLists.filter(x => x.id !== l.id))} title="Delete list"
                                  className="text-gray-300 hover:text-red-500 transition-colors">
                                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : loadingResponses ? (
                    <div className="flex justify-center py-12">
                      <div className="w-5 h-5 border-2 border-gray-300 border-t-gray-900 rounded-full animate-spin" />
                    </div>
                  ) : currentRows.length === 0 ? (
                    <div className="text-center py-12">
                      <p className="text-base font-semibold text-gray-900 mb-4">{currentTitle}</p>
                      <p className="text-gray-500 text-sm font-medium">No responses yet</p>
                      <p className="text-gray-400 text-xs mt-1">Share the form link to start collecting responses.</p>
                      {user?.username && selectedForm && (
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
                      <button onClick={() => { setSelectedForm(null); setActiveList(null); }} className="mt-4 text-xs text-gray-400 hover:text-gray-700 transition-colors underline">
                        ← Back to Forms &amp; Lists
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                          <button onClick={() => { setSelectedForm(null); setActiveList(null); }} className="text-gray-400 hover:text-gray-700 transition-colors" title="Back to Forms & Lists">
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                          </button>
                          <p className="text-base font-semibold text-gray-900">{currentTitle}</p>
                          {activeList && <span className="text-xs font-medium text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">List of {activeList.sourceFormName}</span>}
                        </div>
                        {selectedRowIds.size > 0 && (
                          <button onClick={() => setShowCreateListModal(true)}
                            className="flex-shrink-0 px-3 py-1.5 rounded-lg border-2 border-gray-900 text-xs font-semibold hover:bg-gray-50 transition-colors">
                            Create List from Selected ({selectedRowIds.size})
                          </button>
                        )}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-gray-100">
                              <th className="w-8 py-2 pr-2">
                                <input type="checkbox"
                                  checked={currentRows.length > 0 && selectedRowIds.size === currentRows.length}
                                  onChange={() => setSelectedRowIds(prev => prev.size === currentRows.length ? new Set() : new Set(currentRows.map(r => r.id)))}
                                  className="w-3.5 h-3.5 accent-gray-900 cursor-pointer"
                                />
                              </th>
                              <th className="py-2 pr-2">
                                {showAddColumn ? (
                                  <div className="flex items-center gap-1">
                                    <input autoFocus value={newColumnName} onChange={(e) => setNewColumnName(e.target.value)}
                                      onKeyDown={(e) => { if (e.key === 'Enter') addColumn(); if (e.key === 'Escape') { setShowAddColumn(false); setNewColumnName(''); } }}
                                      placeholder="Column name" className="w-28 px-2 py-1 text-xs border rounded-lg focus:ring-2 focus:ring-[#42a746] focus:border-transparent font-normal normal-case" />
                                    <button onClick={addColumn} className="text-xs text-gray-900 font-semibold hover:underline">Add</button>
                                  </div>
                                ) : (
                                  <button onClick={() => setShowAddColumn(true)} title="Add column"
                                    className="w-6 h-6 rounded-full border-2 border-dashed border-gray-300 text-gray-400 hover:border-gray-900 hover:text-gray-900 transition-colors flex items-center justify-center">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                                  </button>
                                )}
                              </th>
                              {currentFields.map(f => (
                                <th key={f.id} className="text-left py-2 pr-4 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap"
                                  style={tableCustomization.columnColors[f.id] ? { backgroundColor: `${tableCustomization.columnColors[f.id]}1a` } : undefined}>
                                  <span className="inline-flex items-center gap-1.5">
                                    {f.label}
                                    <button onClick={(e) => {
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      setColorPickerStyle({ position: 'fixed', top: rect.bottom + 4, left: rect.left, zIndex: 200 });
                                      setColorPickerFor(p => p?.kind === 'column' && p.id === f.id ? null : { kind: 'column', id: f.id });
                                    }}
                                      className="w-2.5 h-2.5 rounded-full border border-gray-300 flex-shrink-0"
                                      style={{ backgroundColor: tableCustomization.columnColors[f.id] || 'transparent' }}
                                      title="Color this column"
                                    />
                                  </span>
                                </th>
                              ))}
                              {tableCustomization.customColumns.map(col => (
                                <th key={col.id} className="text-left py-2 pr-4 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap"
                                  style={tableCustomization.columnColors[col.id] ? { backgroundColor: `${tableCustomization.columnColors[col.id]}1a` } : undefined}>
                                  <span className="inline-flex items-center gap-1.5">
                                    {col.label}
                                    <button onClick={(e) => {
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      setColorPickerStyle({ position: 'fixed', top: rect.bottom + 4, left: rect.left, zIndex: 200 });
                                      setColorPickerFor(p => p?.kind === 'column' && p.id === col.id ? null : { kind: 'column', id: col.id });
                                    }}
                                      className="w-2.5 h-2.5 rounded-full border border-gray-300 flex-shrink-0"
                                      style={{ backgroundColor: tableCustomization.columnColors[col.id] || 'transparent' }}
                                      title="Color this column"
                                    />
                                    <button onClick={() => deleteColumn(col.id)} title="Delete column" className="text-gray-300 hover:text-red-500 transition-colors flex-shrink-0">
                                      <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                                    </button>
                                  </span>
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {currentRows.map((row) => {
                              const rowColor = tableCustomization.rowColors[row.id];
                              return (
                                <tr key={row.id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors"
                                  style={rowColor ? { backgroundColor: `${rowColor}14`, borderLeft: `3px solid ${rowColor}` } : undefined}>
                                  <td className="py-2 pr-2 align-top">
                                    <div className="flex items-center gap-1.5">
                                      <input type="checkbox" checked={selectedRowIds.has(row.id)} onChange={() => toggleRowSelected(row.id)}
                                        className="w-3.5 h-3.5 accent-gray-900 cursor-pointer" />
                                      <button onClick={(e) => {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        setColorPickerStyle({ position: 'fixed', top: rect.bottom + 4, left: rect.left, zIndex: 200 });
                                        setColorPickerFor(p => p?.kind === 'row' && p.id === row.id ? null : { kind: 'row', id: row.id });
                                      }}
                                        className="w-2.5 h-2.5 rounded-full border border-gray-300 flex-shrink-0"
                                        style={{ backgroundColor: rowColor || 'transparent' }}
                                        title="Flag this row"
                                      />
                                    </div>
                                  </td>
                                  <td />
                                  {currentFields.map(f => {
                                    const cellKey = `${row.id}:${f.id}`;
                                    const expanded = expandedCells.has(cellKey);
                                    const val = row[f.id];
                                    return (
                                      <td key={f.id} className="py-2 pr-4 text-gray-700 align-top max-w-[280px]"
                                        style={tableCustomization.columnColors[f.id] ? { backgroundColor: `${tableCustomization.columnColors[f.id]}0d` } : undefined}>
                                        {val ? (
                                          <button onClick={() => setExpandedCells(prev => { const next = new Set(prev); if (next.has(cellKey)) next.delete(cellKey); else next.add(cellKey); return next; })}
                                            className={`text-left ${expanded ? 'whitespace-normal break-words' : 'truncate block w-full'}`}>
                                            {val}
                                          </button>
                                        ) : '—'}
                                      </td>
                                    );
                                  })}
                                  {tableCustomization.customColumns.map(col => {
                                    const isEditing = editingCell?.rowId === row.id && editingCell?.colId === col.id;
                                    const value = tableCustomization.cellOverrides[row.id]?.[col.id] || '';
                                    return (
                                      <td key={col.id} className="py-2 pr-4 text-gray-700 align-top max-w-[200px]"
                                        style={tableCustomization.columnColors[col.id] ? { backgroundColor: `${tableCustomization.columnColors[col.id]}0d` } : undefined}>
                                        {isEditing ? (
                                          <input autoFocus value={editingCellValue} onChange={(e) => setEditingCellValue(e.target.value)}
                                            onBlur={() => { setCellValue(row.id, col.id, editingCellValue); setEditingCell(null); }}
                                            onKeyDown={(e) => { if (e.key === 'Enter') { setCellValue(row.id, col.id, editingCellValue); setEditingCell(null); } if (e.key === 'Escape') setEditingCell(null); }}
                                            className="w-28 px-2 py-1 text-sm border rounded-lg focus:ring-2 focus:ring-[#42a746] focus:border-transparent" />
                                        ) : (
                                          <button onClick={() => { setEditingCell({ rowId: row.id, colId: col.id }); setEditingCellValue(value); }}
                                            className="text-left hover:bg-gray-100 rounded px-1 -mx-1 py-0.5 transition-colors min-w-[4rem] truncate block w-full">
                                            {value || <span className="text-gray-300">—</span>}
                                          </button>
                                        )}
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <p className="text-xs text-gray-400 mt-3">{currentRows.length} response{currentRows.length !== 1 ? 's' : ''}{selectedRowIds.size > 0 ? ` · ${selectedRowIds.size} selected` : ''}</p>

                      <div className="mt-4 flex flex-wrap gap-2">
                        {allFormsList.filter(f => f.slug !== selectedForm?.slug).map(f => (
                          <button key={f.slug} onClick={() => selectForm(f)}
                            className="px-3 py-1.5 text-xs border border-gray-200 rounded-full hover:border-gray-900 transition-colors text-gray-600">
                            {f.formName}
                          </button>
                        ))}
                        {savedLists.filter(l => l.id !== activeList?.id).map(l => (
                          <button key={l.id} onClick={() => selectList(l)}
                            className="px-3 py-1.5 text-xs border border-gray-200 rounded-full hover:border-gray-900 transition-colors text-gray-600">
                            {l.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {colorPickerFor && (
                    <>
                      <div className="fixed inset-0 z-[199]" onClick={() => setColorPickerFor(null)} />
                      <div style={colorPickerStyle} className="bg-white border border-gray-200 rounded-lg shadow-lg p-2 flex items-center gap-1.5">
                        {TAG_COLORS.map(color => (
                          <button key={color} onClick={() => colorPickerFor.kind === 'row' ? setRowColor(colorPickerFor.id, color) : setColumnColor(colorPickerFor.id, color)}
                            className="w-5 h-5 rounded-full hover:scale-110 transition-transform flex-shrink-0" style={{ backgroundColor: color }} />
                        ))}
                        <button onClick={() => colorPickerFor.kind === 'row' ? setRowColor(colorPickerFor.id, null) : setColumnColor(colorPickerFor.id, null)}
                          title="Clear color" className="w-5 h-5 rounded-full border border-gray-300 flex items-center justify-center flex-shrink-0 text-gray-400 hover:text-gray-700">
                          <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                        </button>
                      </div>
                    </>
                  )}

                  {showCreateListModal && (
                    <div className="fixed inset-0 z-[210] flex items-center justify-center p-4">
                      <div className="absolute inset-0 bg-black/20" onClick={() => setShowCreateListModal(false)} />
                      <div className="relative bg-white border-2 border-black rounded-2xl shadow-lg p-6 w-full max-w-sm">
                        <p className="font-bold text-gray-900 mb-1">Create list from {selectedRowIds.size} response{selectedRowIds.size !== 1 ? 's' : ''}</p>
                        <p className="text-xs text-gray-500 mb-4">This makes an independent copy — editing it won&apos;t change the original.</p>
                        <input autoFocus value={newListName} onChange={(e) => setNewListName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') createListFromSelected(newListName); }}
                          placeholder="List name" className="w-full px-4 py-2.5 border rounded-lg text-sm focus:ring-2 focus:ring-[#42a746] focus:border-transparent mb-4" />
                        <div className="flex gap-3">
                          <button onClick={() => setShowCreateListModal(false)} className="flex-1 py-2.5 border rounded-lg text-sm hover:bg-gray-50 transition-colors">Cancel</button>
                          <button onClick={() => createListFromSelected(newListName)} disabled={!newListName.trim()}
                            className="flex-1 bg-white text-gray-900 font-semibold py-2.5 rounded-lg shadow-lg hover:bg-gray-50 transition-colors duration-300 border-2 border-gray-900 disabled:opacity-50">
                            Create
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-black/10 py-12 mt-8">
        <div className="container mx-auto px-4 text-center">
          <p className="text-sm opacity-70">Made with ❤️ for Locals</p>
        </div>
      </footer>

      {pendingDeleteEvent && (
        <DeleteConfirmPopup
          itemName={pendingDeleteEvent.name}
          onConfirm={() => {
            handleDeleteEvent(pendingDeleteEvent.id);
            setPendingDeleteEvent(null);
            if (editingEvent?.id === pendingDeleteEvent.id) setEditingEvent(null);
          }}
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
          onDelete={() => {
            if (localStorage.getItem(DELETE_PREF_KEY) === 'true') {
              handleDeleteEvent(editingEvent.id);
              setEditingEvent(null);
            } else {
              setPendingDeleteEvent({ id: editingEvent.id, name: editingEvent.name || 'Untitled' });
            }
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

      {/* Integrations panel */}
      {showIntegrationsPanel && (
        <IntegrationsPanel onClose={() => setShowIntegrationsPanel(false)} />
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
const USER_TEMPLATES_KEY = 'lokeet_portal_user_templates';

type UserTemplate = {
  id: string;
  templateName: string;
  templateDescription: string;
  formName: string;
  description: string;
  hostedBy: string;
  nameFieldLabel: string;
  submitButtonText: string;
  confirmationHeader: string;
  confirmationSubheader: string;
  confirmationSignature: string;
  customFields: { id: string; label: string; required: boolean; type: string; options?: string[] }[];
  includeNameField: boolean;
  includeEmailField: boolean;
};

function toSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'form';
}

function PublicFormBuilder({ event, displayName, username, onClose, startInBuilder, onViewResponses }: { event: PortalEvent; displayName: string; username: string; onClose?: () => void; startInBuilder?: boolean; onViewResponses?: (slug: string, formName: string) => void }) {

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

  function loadUserTemplates(): UserTemplate[] {
    try {
      const stored = localStorage.getItem(USER_TEMPLATES_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch { return []; }
  }

  const initialForms = loadForms();
  const [forms, setForms] = useState<RsvpFormConfig[]>(initialForms);
  const [panelView, setPanelView] = useState<'list' | 'detail' | 'builder' | 'google-picker'>(startInBuilder ? 'builder' : 'list');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [showingResponses, setShowingResponses] = useState(false);
  const [responses, setResponses] = useState<Record<string, string>[] | null>(null);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [copied, setCopied] = useState(false);
  const [userTemplates, setUserTemplates] = useState<UserTemplate[]>(loadUserTemplates());
  const [openFormMenuIdx, setOpenFormMenuIdx] = useState<number | null>(null);
  const [formMenuStyle, setFormMenuStyle] = useState<React.CSSProperties>({});
  const formMenuRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [pendingDeleteForm, setPendingDeleteForm] = useState<{ idx: number; name: string } | null>(null);
  const [openTemplateMenuKey, setOpenTemplateMenuKey] = useState<string | null>(null);
  const [templateMenuStyle, setTemplateMenuStyle] = useState<React.CSSProperties>({});
  const templateMenuRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [pendingDeleteTemplate, setPendingDeleteTemplate] = useState<{ key: string; kind: 'public-intake' | 'user'; name: string } | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<{ templates: boolean; yourForms: boolean }>({ templates: false, yourForms: false });
  const [formResponseCounts, setFormResponseCounts] = useState<Record<string, number>>({});
  const [googleForms, setGoogleForms] = useState<GoogleFormSummary[]>([]);
  const [loadingGoogleForms, setLoadingGoogleForms] = useState(false);
  const [googleFormsError, setGoogleFormsError] = useState('');
  const [linkingFormId, setLinkingFormId] = useState<string | null>(null);

  async function openGoogleFormPicker() {
    setPanelView('google-picker');
    setLoadingGoogleForms(true);
    setGoogleFormsError('');
    const result = await api.listGoogleForms();
    setGoogleForms(result.forms);
    if (result.error) setGoogleFormsError(result.error);
    setLoadingGoogleForms(false);
  }

  async function linkGoogleFormToEvent(gf: GoogleFormSummary) {
    setLinkingFormId(gf.id);
    setGoogleFormsError('');
    const result = await api.linkGoogleForm(gf.id);
    setLinkingFormId(null);
    if (!result.success || !result.slug) {
      setGoogleFormsError(result.error || 'Failed to link this form.');
      return;
    }
    const existingIdx = forms.findIndex(f => f.google_form_id === gf.id);
    // hostedBy/nameFieldLabel/confirmation* are meaningless for a Google-synced form (the
    // real form + its confirmation screen live on Google's side) — filled with harmless
    // defaults only to satisfy RsvpFormConfig, never rendered for source === 'google'.
    const config: RsvpFormConfig = {
      formName: result.title || gf.name,
      description: result.description,
      hostedBy: '',
      nameFieldLabel: '',
      confirmationHeader: '',
      confirmationSubheader: '',
      confirmationSignature: '',
      fields: (result.fields || []).map(f => ({ id: f.id, label: f.label, required: false, type: f.type })),
      createdAt: existingIdx >= 0 ? forms[existingIdx].createdAt : new Date().toISOString(),
      source: 'google',
      google_form_id: gf.id,
      slug: result.slug,
    };
    const newForms = existingIdx >= 0
      ? forms.map((f, i) => i === existingIdx ? config : f)
      : [...forms, config];
    localStorage.setItem(FORMS_LIST_KEY(event.id), JSON.stringify(newForms));
    setForms(newForms);
    setActiveIdx(newForms.findIndex(f => f.google_form_id === gf.id));
    setShowingResponses(false);
    setResponses(null);
    setPanelView('detail');
  }

  useEffect(() => {
    let cancelled = false;
    forms.forEach(f => {
      const slug = toSlug(f.formName || event.name || 'form');
      api.getPortalFormResponses(slug).then(res => {
        if (!cancelled) setFormResponseCounts(prev => ({ ...prev, [slug]: res.length }));
      });
    });
    return () => { cancelled = true; };
  }, [forms, event.name]);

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
  const [editingUserTemplateId, setEditingUserTemplateId] = useState<string | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [templateDescription, setTemplateDescription] = useState('');

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lokeet.io';

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (openFormMenuIdx === null) return;
      const el = formMenuRefs.current[openFormMenuIdx];
      if (el && !el.contains(e.target as Node)) setOpenFormMenuIdx(null);
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [openFormMenuIdx]);

  function handleDeleteForm(idx: number) {
    const next = forms.filter((_, i) => i !== idx);
    setForms(next);
    try { localStorage.setItem(FORMS_LIST_KEY(event.id), JSON.stringify(next)); } catch {}
  }

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (openTemplateMenuKey === null) return;
      const el = templateMenuRefs.current[openTemplateMenuKey];
      if (el && !el.contains(e.target as Node)) setOpenTemplateMenuKey(null);
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [openTemplateMenuKey]);

  function persistUserTemplates(list: UserTemplate[]) {
    setUserTemplates(list);
    try { localStorage.setItem(USER_TEMPLATES_KEY, JSON.stringify(list)); } catch {}
  }

  function handleDeleteUserTemplate(id: string) {
    persistUserTemplates(userTemplates.filter(t => t.id !== id));
  }

  function duplicateTemplate(t: { kind: 'public-intake' | 'user'; tpl?: UserTemplate }, id: string) {
    if (t.kind === 'user' && t.tpl) {
      const copy: UserTemplate = { ...t.tpl, id, templateName: `${t.tpl.templateName || t.tpl.formName || 'Untitled Template'} (Copy)` };
      persistUserTemplates([...userTemplates, copy]);
      return;
    }
    const saved = (() => { try { const r = localStorage.getItem(TEMPLATE_KEY('public-intake')); return r ? JSON.parse(r) : null; } catch { return null; } })();
    const copy: UserTemplate = {
      id,
      templateName: 'Public Intake Form (Copy)',
      templateDescription: saved?.templateDescription ?? '',
      formName: saved?.formName ?? '',
      description: saved?.description ?? '',
      hostedBy: saved?.hostedBy ?? displayName,
      nameFieldLabel: saved?.nameFieldLabel ?? 'Full Name',
      submitButtonText: saved?.submitButtonText ?? 'Request Invite',
      confirmationHeader: saved?.confirmationHeader ?? "You're on the list!",
      confirmationSubheader: saved?.confirmationSubheader ?? "Thank you for your interest! We'll be in touch soon.",
      confirmationSignature: saved?.confirmationSignature ?? (displayName ? `Hosted by ${displayName}` : ''),
      customFields: saved?.customFields ?? [],
      includeNameField: true,
      includeEmailField: true,
    };
    persistUserTemplates([...userTemplates, copy]);
  }

  function saveFormAsTemplate(idx: number, id: string) {
    const f = forms[idx];
    if (!f) return;
    const hasName = f.fields.some(x => x.id === 'name');
    const hasEmail = f.fields.some(x => x.id === 'email');
    const newTemplate: UserTemplate = {
      id,
      templateName: f.formName || 'Untitled Template',
      templateDescription: f.description ?? '',
      formName: f.formName,
      description: f.description ?? '',
      hostedBy: f.hostedBy,
      nameFieldLabel: f.nameFieldLabel,
      submitButtonText: f.submitButtonText ?? 'Request Invite',
      confirmationHeader: f.confirmationHeader,
      confirmationSubheader: f.confirmationSubheader,
      confirmationSignature: f.confirmationSignature,
      customFields: f.fields.filter(x => !['name', 'email', 'hosted_by'].includes(x.id)).map(x => ({ ...x, type: x.type ?? 'text' })),
      includeNameField: hasName,
      includeEmailField: hasEmail,
    };
    persistUserTemplates([...userTemplates, newTemplate]);
  }

  function openUserTemplateBuilder(tpl: UserTemplate) {
    setFormName(tpl.formName ?? '');
    setFormDescription(tpl.description ?? '');
    setHostedBy(tpl.hostedBy ?? '');
    setNameFieldLabel(tpl.nameFieldLabel ?? 'Full Name');
    setSubmitButtonText(tpl.submitButtonText ?? '');
    setConfirmationHeader(tpl.confirmationHeader ?? '');
    setConfirmationSubheader(tpl.confirmationSubheader ?? '');
    setConfirmationSignature(tpl.confirmationSignature ?? '');
    setCustomFields(tpl.customFields ?? []);
    setIncludeNameField(tpl.includeNameField ?? true);
    setIncludeEmailField(tpl.includeEmailField ?? true);
    setIsCustomMode(!(tpl.includeNameField ?? true) || !(tpl.includeEmailField ?? true));
    setIsEditingTemplate(false);
    setEditingTemplateType(null);
    setEditingUserTemplateId(null);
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

  function openEditUserTemplate(tpl: UserTemplate) {
    setTemplateName(tpl.templateName ?? '');
    setTemplateDescription(tpl.templateDescription ?? '');
    setFormName(tpl.formName ?? '');
    setFormDescription(tpl.description ?? '');
    setHostedBy(tpl.hostedBy ?? '');
    setNameFieldLabel(tpl.nameFieldLabel ?? 'Full Name');
    setSubmitButtonText(tpl.submitButtonText ?? '');
    setConfirmationHeader(tpl.confirmationHeader ?? '');
    setConfirmationSubheader(tpl.confirmationSubheader ?? '');
    setConfirmationSignature(tpl.confirmationSignature ?? '');
    setCustomFields(tpl.customFields ?? []);
    setIncludeNameField(tpl.includeNameField ?? true);
    setIncludeEmailField(tpl.includeEmailField ?? true);
    setIsCustomMode(!(tpl.includeNameField ?? true) || !(tpl.includeEmailField ?? true));
    setIsEditingTemplate(true);
    setEditingTemplateType(null);
    setEditingUserTemplateId(tpl.id);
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
    setEditingUserTemplateId(null);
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

  function duplicateForm(idx: number) {
    const f = forms[idx];
    if (!f) return;
    setFormName(f.formName ? `${f.formName} (Copy)` : '');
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
    setIsEditingTemplate(false);
    setEditingTemplateType(null);
    setEditingUserTemplateId(null);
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
    setEditingUserTemplateId(null);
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
    setEditingUserTemplateId(null);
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
    if (!editingTemplateType && !editingUserTemplateId) return;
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
    if (editingTemplateType) {
      localStorage.setItem(TEMPLATE_KEY(editingTemplateType), JSON.stringify(data));
    } else if (editingUserTemplateId) {
      persistUserTemplates(userTemplates.map(t => t.id === editingUserTemplateId ? { ...data, id: editingUserTemplateId } : t));
    }
    setIsEditingTemplate(false);
    setEditingTemplateType(null);
    setEditingUserTemplateId(null);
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

  // Templates section: Custom Form is always pinned first; Public Intake Form + any
  // user-saved templates are merged and sorted alphabetically after it.
  const otherTemplates: { key: string; name: string; description: string; kind: 'public-intake' | 'user'; tpl?: UserTemplate }[] = [
    { key: 'public-intake', name: 'Public Intake Form', description: 'Pre-filled with event info and standard name + email fields.', kind: 'public-intake' as const },
    ...userTemplates.map(t => ({ key: t.id, name: t.templateName || t.formName || 'Untitled Template', description: t.templateDescription || 'Reusable form template.', kind: 'user' as const, tpl: t })),
  ].sort((a, b) => a.name.localeCompare(b.name));

  // ── Google Forms picker ──
  if (panelView === 'google-picker') {
    return (
      <div className="space-y-5">
        <button type="button" onClick={() => setPanelView('list')}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          All Forms
        </button>
        <div>
          <p className="font-semibold text-gray-900 text-sm mb-0.5">Import a Google Form</p>
          <p className="text-xs text-gray-400 leading-snug">Pick a form to link — its responses sync into Lokeet.</p>
        </div>

        {loadingGoogleForms ? (
          <div className="flex justify-center py-12">
            <div className="w-5 h-5 border-2 border-gray-300 border-t-gray-900 rounded-full animate-spin" />
          </div>
        ) : googleFormsError ? (
          <div className="flex flex-col items-center justify-center py-12 text-center gap-2">
            <p className="text-sm text-gray-500">{googleFormsError}</p>
            {googleFormsError.toLowerCase().includes('not connected') && (
              <p className="text-xs text-gray-400">Connect Google Forms from the menu → Integrations first.</p>
            )}
          </div>
        ) : googleForms.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center gap-2">
            <p className="text-sm text-gray-500">No Google Forms found in your account.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {googleForms.map(gf => {
              const alreadyLinked = forms.some(f => f.google_form_id === gf.id);
              return (
                <div key={gf.id} className="bg-white border-2 border-gray-100 rounded-xl p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 text-sm truncate">{gf.name}</p>
                    {gf.modified_time && (
                      <p className="text-xs text-gray-400 mt-0.5">Edited {new Date(gf.modified_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>
                    )}
                  </div>
                  <button type="button" onClick={() => linkGoogleFormToEvent(gf)}
                    disabled={linkingFormId === gf.id}
                    className="flex-shrink-0 px-3 py-1.5 rounded-lg border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors disabled:opacity-50">
                    {linkingFormId === gf.id ? 'Linking…' : alreadyLinked ? 'Re-sync' : 'Link'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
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
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setCollapsedSections(p => ({ ...p, templates: !p.templates }))}
              className="text-gray-400 hover:text-gray-700 transition-colors text-xs font-bold w-3 text-left">
              {collapsedSections.templates ? '>' : '˅'}
            </button>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
              Templates{collapsedSections.templates ? '…' : ''}
            </p>
          </div>

          {!collapsedSections.templates && <>
          {/* Custom Form template */}
          <div className="bg-white border-2 border-gray-100 rounded-xl overflow-hidden">
            <div className="p-4 flex items-start gap-3">
              <button type="button" onClick={() => openCustomBuilder()} title="Create new form"
                className="w-8 h-8 rounded-lg bg-gray-200 hover:bg-gray-300 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-600">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
              </button>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-900 text-sm mb-0.5">Custom Form</p>
                <p className="text-xs text-gray-400 leading-snug">Blank form — add only what you need. All fields optional and removable.</p>
              </div>
            </div>
          </div>

          {/* Google Forms — import an existing form */}
          <div className="bg-white border-2 border-gray-100 rounded-xl overflow-hidden">
            <div className="p-4 flex items-start gap-3">
              <button type="button" onClick={() => openGoogleFormPicker()} title="Import a Google Form"
                className="w-8 h-8 rounded-lg bg-[#673ab7] hover:bg-[#5c33a3] flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/>
                </svg>
              </button>
              <button type="button" onClick={() => openGoogleFormPicker()} className="flex-1 min-w-0 text-left">
                <p className="font-semibold text-gray-900 text-sm mb-0.5">Google Forms</p>
                <p className="text-xs text-gray-400 leading-snug">Import an existing Google Form and sync its responses here.</p>
              </button>
            </div>
          </div>

          {/* Public Intake Form + user-saved templates, alphabetical */}
          {otherTemplates.map(t => (
            <div key={t.key} className="bg-white border-2 border-gray-100 rounded-xl overflow-hidden">
              <div className="p-4 flex items-start gap-3">
                <div ref={(el) => { templateMenuRefs.current[t.key] = el; }} className="relative flex-shrink-0 h-8 flex items-center justify-center">
                  <button type="button" onClick={() => {
                    if (openTemplateMenuKey !== t.key) {
                      const rect = templateMenuRefs.current[t.key]?.getBoundingClientRect();
                      if (rect) setTemplateMenuStyle({ position: 'fixed', top: rect.bottom + 4, left: rect.left, zIndex: 200 });
                    }
                    setOpenTemplateMenuKey(p => p === t.key ? null : t.key);
                  }} title="More options"
                    className="text-gray-400 hover:text-gray-700 transition">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  </button>
                  {openTemplateMenuKey === t.key && (
                    <div style={templateMenuStyle} className="bg-white border border-gray-200 rounded-lg shadow-lg py-1 w-40">
                      <button type="button" onClick={() => {
                        setOpenTemplateMenuKey(null);
                        if (t.kind === 'public-intake') openEditTemplate('public-intake'); else openEditUserTemplate(t.tpl!);
                      }}
                        className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                        Edit Template
                      </button>
                      <button type="button" onClick={() => { duplicateTemplate(t, `tpl_${Date.now()}`); setOpenTemplateMenuKey(null); }}
                        className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                        Duplicate Template
                      </button>
                      <button type="button" onClick={() => {
                        setOpenTemplateMenuKey(null);
                        if (t.kind === 'public-intake') openBuilder(null); else openUserTemplateBuilder(t.tpl!);
                      }}
                        className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                        Create New Form
                      </button>
                      {t.kind === 'user' && (
                        <button type="button" onClick={() => {
                          setOpenTemplateMenuKey(null);
                          setPendingDeleteTemplate({ key: t.key, kind: t.kind, name: t.name });
                        }}
                          className="w-full text-left px-3 py-2 text-sm text-red-500 hover:bg-red-50 transition-colors">
                          Delete Template
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${t.kind === 'public-intake' ? 'bg-gray-900' : 'bg-gray-200'}`}>
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={t.kind === 'public-intake' ? 'white' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={t.kind === 'public-intake' ? '' : 'text-gray-600'}>
                    <rect x="3" y="3" width="18" height="18" rx="3"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/>
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 text-sm mb-0.5">{t.name}</p>
                  <p className="text-xs text-gray-400 leading-snug">{t.description}</p>
                </div>
              </div>
            </div>
          ))}
          </>}
        </div>

        {pendingDeleteTemplate && (
          <DeleteConfirmPopup
            itemName={pendingDeleteTemplate.name}
            onConfirm={() => { handleDeleteUserTemplate(pendingDeleteTemplate.key); setPendingDeleteTemplate(null); }}
            onCancel={() => setPendingDeleteTemplate(null)}
          />
        )}

        {forms.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setCollapsedSections(p => ({ ...p, yourForms: !p.yourForms }))}
                className="text-gray-400 hover:text-gray-700 transition-colors text-xs font-bold w-3 text-left">
                {collapsedSections.yourForms ? '>' : '˅'}
              </button>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
                Your Forms{collapsedSections.yourForms ? '…' : ''}
              </p>
            </div>
            {!collapsedSections.yourForms && forms.map((f, i) => (
              <div key={i} className="bg-white border-2 border-gray-100 rounded-xl overflow-hidden hover:border-gray-300 transition-colors">
                <div className="p-4 flex items-start gap-3">
                  <div ref={(el) => { formMenuRefs.current[i] = el; }} className="relative flex-shrink-0 h-8 flex items-center justify-center">
                    <button type="button" onClick={() => {
                      if (openFormMenuIdx !== i) {
                        const rect = formMenuRefs.current[i]?.getBoundingClientRect();
                        if (rect) setFormMenuStyle({ position: 'fixed', top: rect.bottom + 4, left: rect.left, zIndex: 200 });
                      }
                      setOpenFormMenuIdx(p => p === i ? null : i);
                    }} title="More options"
                      className="text-gray-400 hover:text-gray-700 transition">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    </button>
                    {openFormMenuIdx === i && (
                      <div style={formMenuStyle} className="bg-white border border-gray-200 rounded-lg shadow-lg py-1 w-40">
                        {f.source === 'google' ? (
                          <button type="button" onClick={() => { setOpenFormMenuIdx(null); if (f.google_form_id) linkGoogleFormToEvent({ id: f.google_form_id, name: f.formName }); }}
                            className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                            Re-sync
                          </button>
                        ) : (
                          <>
                            <button type="button" onClick={() => { openBuilder(i); setOpenFormMenuIdx(null); }}
                              className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                              Edit Form
                            </button>
                            <button type="button" onClick={() => { duplicateForm(i); setOpenFormMenuIdx(null); }}
                              className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                              Duplicate Form
                            </button>
                            <button type="button" onClick={() => { saveFormAsTemplate(i, `tpl_${Date.now()}`); setOpenFormMenuIdx(null); }}
                              className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                              Save as Template
                            </button>
                          </>
                        )}
                        <button type="button" onClick={() => {
                          setOpenFormMenuIdx(null);
                          const name = f.formName || 'Untitled Form';
                          if (typeof window !== 'undefined' && localStorage.getItem(DELETE_PREF_KEY) === 'true') {
                            handleDeleteForm(i);
                          } else {
                            setPendingDeleteForm({ idx: i, name });
                          }
                        }}
                          className="w-full text-left px-3 py-2 text-sm text-red-500 hover:bg-red-50 transition-colors">
                          Delete Form
                        </button>
                      </div>
                    )}
                  </div>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${f.source === 'google' ? 'bg-[#673ab7]' : 'bg-gray-200'}`}>
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={f.source === 'google' ? 'white' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={f.source === 'google' ? '' : 'text-gray-600'}>
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
                    </svg>
                  </div>
                  <button type="button"
                    onClick={() => { setActiveIdx(i); setShowingResponses(false); setResponses(null); setPanelView('detail'); }}
                    className="flex-1 min-w-0 text-left">
                    <p className="font-semibold text-gray-900 text-sm">{f.formName || 'Untitled Form'}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      Created {new Date(f.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · {f.fields.filter(x => x.id !== 'hosted_by').length} fields · {formResponseCounts[toSlug(f.formName || event.name || 'form')] ?? '…'} responses
                    </p>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {pendingDeleteForm && (
          <DeleteConfirmPopup
            itemName={pendingDeleteForm.name}
            onConfirm={() => { handleDeleteForm(pendingDeleteForm.idx); setPendingDeleteForm(null); }}
            onCancel={() => setPendingDeleteForm(null)}
          />
        )}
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
        <button type="button" onClick={() => { setPanelView('list'); setActiveIdx(null); }}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          All Forms
        </button>

        <div className="bg-gray-50 border border-gray-100 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${savedForm.source === 'google' ? 'bg-[#673ab7]' : 'bg-gray-900'}`}>
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-gray-900 text-sm">{savedForm.formName || 'Your form'}{savedForm.source === 'google' ? ' is synced' : ' is live'}</p>
              <p className="text-xs text-gray-600 mt-0.5">
                {savedForm.source === 'google' ? 'Synced from Google Forms · re-sync to pull new responses.' : `Hosted by ${savedForm.hostedBy || 'you'} · Share the link below.`}
              </p>
            </div>
          </div>
          <div className="flex gap-2 flex-shrink-0">
            {savedForm.source === 'google' ? (
              <>
                <a href={`https://docs.google.com/forms/d/${savedForm.google_form_id}/edit`} target="_blank" rel="noopener noreferrer"
                  className="flex-shrink-0 px-4 py-2.5 rounded-lg border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors">
                  View on Google
                </a>
                <button type="button"
                  disabled={linkingFormId === savedForm.google_form_id}
                  onClick={() => savedForm.google_form_id && linkGoogleFormToEvent({ id: savedForm.google_form_id, name: savedForm.formName })}
                  className="flex-shrink-0 px-4 py-2.5 rounded-lg border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors disabled:opacity-50">
                  {linkingFormId === savedForm.google_form_id ? 'Syncing…' : 'Sync Now'}
                </button>
              </>
            ) : (
              <button type="button" onClick={() => openBuilder(activeIdx)}
                className="flex-shrink-0 px-4 py-2.5 rounded-lg border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors">Edit Form</button>
            )}
            <button type="button" onClick={async () => {
              const slug = savedForm.slug || toSlug(savedForm.formName || event.name || 'form');
              if (onViewResponses) {
                onViewResponses(slug, savedForm.formName);
              } else {
                setShowingResponses(true);
                setLoadingResponses(true);
                setResponses(null);
                const data = await api.getPortalFormResponses(slug);
                setResponses(data);
                setLoadingResponses(false);
              }
            }}
              className="flex-shrink-0 px-4 py-2.5 rounded-lg border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors">
              View Responses
            </button>
          </div>
        </div>

        {savedForm.source === 'google' ? (
          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Google Form Link</label>
            <div className="flex gap-2">
              <div className="flex-1 px-3 py-2.5 bg-gray-50 border rounded-lg text-sm text-gray-700 truncate font-mono">
                {`https://docs.google.com/forms/d/${savedForm.google_form_id}/viewform`}
              </div>
              <a href={`https://docs.google.com/forms/d/${savedForm.google_form_id}/viewform`} target="_blank" rel="noopener noreferrer"
                className="flex-shrink-0 px-4 py-2.5 rounded-lg border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors flex items-center gap-1.5">
                Open
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                  <polyline points="15 3 21 3 21 9"/>
                  <line x1="10" y1="14" x2="21" y2="3"/>
                </svg>
              </a>
            </div>
          </div>
        ) : (
        <div>
          <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Invite Link</label>
          <div className="flex gap-2">
            <div className="flex-1 px-3 py-2.5 bg-gray-50 border rounded-lg text-sm text-gray-700 truncate font-mono">{link}</div>
            <button type="button" onClick={() => { navigator.clipboard.writeText(link).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
              className={`flex-shrink-0 px-4 py-2.5 rounded-lg border-2 text-sm font-semibold transition-colors ${copied ? 'border-gray-900 text-gray-900 bg-gray-50' : 'border-gray-900 hover:bg-gray-50'}`}>
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <a href={link} target="_blank" rel="noopener noreferrer"
              className="flex-shrink-0 px-4 py-2.5 rounded-lg border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors flex items-center gap-1.5">
              Open
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                <polyline points="15 3 21 3 21 9"/>
                <line x1="10" y1="14" x2="21" y2="3"/>
              </svg>
            </a>
          </div>
        </div>
        )}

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
      </div>
    );
  }

  // ── Builder view — Step 1: Fields ──
  if (builderStep === 'fields') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => { if (isEditingTemplate) { setIsEditingTemplate(false); setEditingTemplateType(null); setEditingUserTemplateId(null); } setPanelView(activeIdx !== null ? 'detail' : 'list'); }}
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

function NewEventModal({ onClose, onSave, onDelete, existingEvent, sharedCategories, sharedTags, customCategories, customTags, onAddCategory, onDeleteCategory, onAddTag, onDeleteTag, tagsByCategory }: {
  onClose: () => void;
  onSave: (evt: Omit<PortalEvent, 'id' | 'created_at'>) => void;
  onDelete?: () => void;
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
              {existingEvent && onDelete ? (
                <button type="button" onClick={onDelete}
                  className="flex-1 py-3 border border-red-200 text-red-500 rounded-lg text-sm font-semibold hover:bg-red-50 transition-colors">Delete</button>
              ) : (
                <button type="button" onClick={onClose}
                  className="flex-1 py-3 border rounded-lg text-sm hover:bg-gray-50 transition-colors">Cancel</button>
              )}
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
