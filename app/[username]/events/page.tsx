'use client';

import { useEffect, useState, useRef, Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { api, PortalEvent } from '@/lib/api';
import Link from 'next/link';
import { MapView } from '@/components/ui/map-view';

function formatDate(dateStr: string) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateShort(dateStr: string) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function PublicPortalContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const username = (params.username as string)?.replace('@', '');

  const cityFilter = searchParams.get('city') || 'all';
  const categoryFilter = searchParams.get('category') || 'all';
  const tagFilter = searchParams.get('tag') || 'all';
  const dateFrom = searchParams.get('dateFrom') || '';
  const dateTo = searchParams.get('dateTo') || '';
  const sortBy = (searchParams.get('sort') || 'date') as 'date' | 'name' | 'category';
  const sortDir = (searchParams.get('dir') || 'asc') as 'asc' | 'desc';
  const viewParam = searchParams.get('view') as 'list' | 'calendar' | 'map' | null;

  const [events, setEvents] = useState<PortalEvent[]>([]);
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [viewMode, setViewMode] = useState<'list' | 'calendar' | 'map'>(
    viewParam === 'calendar' || viewParam === 'map' ? viewParam : 'list'
  );
  const [calMonth, setCalMonth] = useState(() => new Date());
  const [selectedCalEvent, setSelectedCalEvent] = useState<PortalEvent | null>(null);

  function snapToFirstEvent(evts: PortalEvent[]) {
    const first = evts.filter(e => e.date).sort((a, b) => a.date!.localeCompare(b.date!))[0];
    if (first) setCalMonth(new Date(first.date! + 'T12:00:00'));
  }

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    async function load() {
      const [data, profile] = await Promise.all([
        api.getPublicPortalEvents(username),
        api.getPublicProfile(username),
      ]);
      if (data === null) { setNotFound(true); }
      else {
        setEvents(data);
        // If calendar view was set via URL param, snap to first event on load
        if (viewParam === 'calendar') {
          const first = (data as PortalEvent[]).filter(e => e.date).sort((a, b) => a.date!.localeCompare(b.date!))[0];
          if (first) setCalMonth(new Date(first.date! + 'T12:00:00'));
        }
      }
      if (profile?.display_name) setDisplayName(profile.display_name);
      setLoading(false);
    }
    load();
  }, [username]);

  const filtered = events.filter(e => {
    if (cityFilter !== 'all' && e.city !== cityFilter) return false;
    if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
    if (tagFilter !== 'all' && !(e.tags || []).includes(tagFilter)) return false;
    if (dateFrom || dateTo) {
      if (!e.date) return false;
      const d = new Date(e.date + 'T12:00:00');
      if (dateFrom && d < new Date(dateFrom + 'T00:00:00')) return false;
      if (dateTo && d > new Date(dateTo + 'T23:59:59')) return false;
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === 'date') {
      if (!a.date) return 1; if (!b.date) return -1;
      const diff = new Date(a.date).getTime() - new Date(b.date).getTime();
      return sortDir === 'asc' ? diff : -diff;
    }
    if (sortBy === 'category') {
      const ca = a.category || '', cb = b.category || '';
      return sortDir === 'asc' ? ca.localeCompare(cb) : cb.localeCompare(ca);
    }
    return sortDir === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
  });

  const activeFilters: { label: string; value: string }[] = [];
  if (cityFilter !== 'all') activeFilters.push({ label: 'City', value: cityFilter });
  if (categoryFilter !== 'all') activeFilters.push({ label: 'Category', value: categoryFilter });
  if (tagFilter !== 'all') activeFilters.push({ label: 'Tag', value: tagFilter });
  if (dateFrom || dateTo) {
    const label = dateFrom && dateTo
      ? `${formatDateShort(dateFrom)} – ${formatDateShort(dateTo)}`
      : dateFrom ? `From ${formatDateShort(dateFrom)}` : `Until ${formatDateShort(dateTo)}`;
    activeFilters.push({ label: 'Dates', value: label });
  }
  if (sortBy !== 'date') activeFilters.push({ label: 'Sort', value: sortBy });
  if (sortDir !== 'asc') activeFilters.push({ label: 'Order', value: 'newest first' });

  const headingName = displayName || username;

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5] flex items-center justify-center">
        <p className="text-gray-400 text-sm">Loading…</p>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5] flex items-center justify-center p-4">
        <div className="bg-white border-2 border-black rounded-3xl shadow-lg p-8 text-center max-w-sm w-full">
          <p className="text-gray-500">Portal not found.</p>
          <Link href="https://lokeet.io" className="mt-4 inline-block text-sm font-semibold text-gray-900 hover:underline">Back to Lokeet</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5]">
      <header className="bg-white border-b border-black/10 sticky top-0 z-30">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex flex-col sm:flex-row sm:items-center sm:gap-3">
              <span className="text-2xl font-bold">{headingName}</span>
              <span className="text-xs sm:text-sm text-gray-400 font-medium">
                @{username} on <Link href="https://lokeet.io" className="hover:text-gray-600 transition-colors">Lokeet</Link>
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

      {/* Active filter pills */}
      {activeFilters.length > 0 && (
        <div className="bg-white border-b border-black/5 px-4 py-2">
          <div className="container mx-auto flex flex-wrap gap-2 items-center">
            <span className="text-xs text-gray-400">Showing:</span>
            {activeFilters.map(f => (
              <span key={f.label} className="px-2.5 py-1 text-xs rounded-full bg-gray-100 border border-gray-200 text-gray-700">
                <span className="text-gray-400">{f.label}: </span>{f.value}
              </span>
            ))}
          </div>
        </div>
      )}

      <main className="container mx-auto px-4 py-8">

        {/* All Events header + view toggles */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-baseline gap-3">
            <h2 className="text-xl font-bold">All Events</h2>
            <span className="text-sm text-gray-500">{filtered.length} event{filtered.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" title="List view" onClick={() => setViewMode('list')} className={`p-1.5 rounded transition-colors ${viewMode === 'list' ? 'text-gray-900 bg-gray-100' : 'text-gray-400 hover:text-gray-700'}`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            </button>
            <button type="button" title="Calendar view" onClick={() => { snapToFirstEvent(filtered); setViewMode('calendar'); }} className={`p-1.5 rounded transition-colors ${viewMode === 'calendar' ? 'text-gray-900 bg-gray-100' : 'text-gray-400 hover:text-gray-700'}`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            </button>
            <button type="button" title="Map view" onClick={() => setViewMode('map')} className={`p-1.5 rounded transition-colors ${viewMode === 'map' ? 'text-gray-900 bg-gray-100' : 'text-gray-400 hover:text-gray-700'}`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
            </button>
          </div>
        </div>

        {/* Calendar view */}
        {viewMode === 'calendar' && (() => {
          const cy = calMonth.getFullYear(), cm = calMonth.getMonth();
          const daysInMonth = new Date(cy, cm + 1, 0).getDate();
          const startDow = new Date(cy, cm, 1).getDay();
          const byDate: Record<string, typeof filtered> = {};
          filtered.forEach(e => { const d = e.date?.slice(0, 10); if (d) { byDate[d] = [...(byDate[d] || []), e]; } });
          const todayStr = new Date().toISOString().slice(0, 10);
          const monthLabel = calMonth.toLocaleString('default', { month: 'long', year: 'numeric' });
          return (
            <div className="bg-white rounded-lg shadow p-4 mb-4">
              <div className="flex items-center justify-between mb-4">
                <button type="button" onClick={() => setCalMonth(new Date(cy, cm - 1, 1))} className="p-1.5 rounded hover:bg-gray-100 transition-colors">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
                </button>
                <span className="font-semibold text-sm">{monthLabel}</span>
                <button type="button" onClick={() => setCalMonth(new Date(cy, cm + 1, 1))} className="p-1.5 rounded hover:bg-gray-100 transition-colors">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6"/></svg>
                </button>
              </div>
              <div className="grid grid-cols-7 text-center text-xs text-gray-400 mb-1">
                {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => <div key={d} className="py-1 font-medium">{d}</div>)}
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
                        <button key={idx} type="button" onClick={() => setSelectedCalEvent(ev)}
                          className="w-full text-left text-[10px] leading-tight bg-[#42a746]/10 text-[#2d7a30] rounded px-0.5 py-0.5 truncate mb-0.5 hover:bg-[#42a746]/25 transition-colors cursor-pointer">
                          {ev.name}
                        </button>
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
          <div className="mb-4">
            <MapView
              pins={filtered.map(evt => ({
                address: evt.address,
                city: evt.city,
                state: evt.state,
                title: evt.name || 'Event',
                subtitle: [evt.address, evt.city].filter(Boolean).join(', '),
              }))}
            />
          </div>
        )}

        {/* List view */}
        {viewMode === 'list' && (
          <div className="space-y-4">
            {filtered.length === 0 ? (
              <div className="bg-white rounded-lg shadow p-12 text-center">
                <p className="text-gray-400">{events.length === 0 ? 'No events yet.' : 'No events match these filters.'}</p>
              </div>
            ) : (
              filtered.map(evt => (
                <div key={evt.id} className="bg-white rounded-lg shadow p-6">
                  <div className="flex items-start gap-2 mb-1">
                    <h3 className="text-lg font-semibold flex-1">{evt.name || 'Untitled'}</h3>
                    {evt.category && (
                      <span className="flex-shrink-0 mt-1 px-2 py-0.5 rounded-full text-xs border border-gray-200 text-gray-500">{evt.category}</span>
                    )}
                  </div>
                  {evt.date && (
                    <p className="text-sm text-[#42a746] font-medium mb-2">{formatDate(evt.date)}</p>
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
              ))
            )}
          </div>
        )}

      </main>

      <footer className="text-center py-8">
        <p className="text-xs text-gray-400">Powered by <Link href="https://lokeet.io" className="hover:text-gray-600 transition-colors">Lokeet</Link></p>
      </footer>

      {/* Calendar event popup */}
      {selectedCalEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setSelectedCalEvent(null)}>
          <div className="absolute inset-0 bg-black/30" />
          <div className="relative bg-white border-2 border-black rounded-2xl shadow-xl p-6 w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setSelectedCalEvent(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 transition-colors"
              aria-label="Close"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>

            <div className="pr-6">
              <div className="flex items-start gap-2 mb-1">
                <h3 className="text-xl font-bold flex-1">{selectedCalEvent.name || 'Untitled'}</h3>
                {selectedCalEvent.category && (
                  <span className="flex-shrink-0 mt-1 px-2 py-0.5 rounded-full text-xs border border-gray-200 text-gray-500">{selectedCalEvent.category}</span>
                )}
              </div>

              {selectedCalEvent.date && (
                <p className="text-sm text-[#42a746] font-medium mt-2">{formatDate(selectedCalEvent.date)}</p>
              )}

              {(selectedCalEvent.address || selectedCalEvent.city) && (
                <p className="text-sm text-gray-500 mt-1">
                  {[selectedCalEvent.address, selectedCalEvent.city, selectedCalEvent.state].filter(Boolean).join(', ')}
                </p>
              )}

              {(selectedCalEvent.tags || []).length > 0 && (
                <div className="flex gap-2 flex-wrap mt-3">
                  {selectedCalEvent.tags!.map(tag => (
                    <span key={tag} className="px-2 py-0.5 text-xs rounded-full bg-gray-100 border border-gray-100 text-gray-500">{tag}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PublicPortalPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gradient-to-br from-gray-100 to-[#f9f8e5] flex items-center justify-center">
        <p className="text-gray-400 text-sm">Loading…</p>
      </div>
    }>
      <PublicPortalContent />
    </Suspense>
  );
}
