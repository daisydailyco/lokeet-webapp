'use client';

import { useState, useRef, useEffect } from 'react';
import { Mail, Pencil } from 'lucide-react';
import { api, PortalEvent, RsvpFormConfig } from '@/lib/api';

// ─── Constants ───────────────────────────────────────────────────────────────

const DELETE_PREF_KEY = 'lokeet_skip_delete_confirm';

// ─── DeleteConfirmPopup ──────────────────────────────────────────────────────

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

// ─── DeletableSelect ─────────────────────────────────────────────────────────

function DeletableSelect({ value, onChange, options, onDelete, defaultLabel, defaultValue = 'all', addNewLabel, onAddNew, className = '', deleteWarning, optionGroups, square = false }: {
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
  square?: boolean;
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
        className={square
          ? 'w-full px-4 py-2 border rounded-lg bg-white text-sm flex items-center gap-2'
          : `px-3 py-1.5 text-xs rounded-full border flex items-center gap-1.5 whitespace-nowrap transition-colors ${value !== defaultValue ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-100 border-gray-200 text-gray-700 hover:bg-gray-200'}`}>
        <span className={square ? 'flex-1 text-left truncate' : 'truncate max-w-[140px]'}>{value === defaultValue ? defaultLabel : selectedLabel}</span>
        {!square && value !== defaultValue && (
          <span
            role="button"
            onClick={e => { e.stopPropagation(); onChange(defaultValue); setOpen(false); }}
            className="flex-shrink-0 opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </span>
        )}
        {(square || value === defaultValue) && (
          <svg xmlns="http://www.w3.org/2000/svg" width={square ? 12 : 10} height={square ? 12 : 10} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}><polyline points="6 9 12 15 18 9"/></svg>
        )}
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

export function InvitePanel({ event, onClose, displayName, username }: { event: PortalEvent; onClose: () => void; displayName: string; username: string }) {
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

function PublicFormBuilder({ event, displayName, username }: { event: PortalEvent; displayName: string; username: string }) {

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
  const [panelView, setPanelView] = useState<'list' | 'detail' | 'builder'>('list');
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
  const [formName, setFormName] = useState('');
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

  // ── List view ──
  if (panelView === 'list') {
    return (
      <div className="space-y-5">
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
                  <div className="w-8 h-8 rounded-lg bg-gray-200 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-600">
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
        <button type="button" onClick={() => setPanelView('list')}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          All Forms
        </button>

        <div className="bg-gray-50 border border-gray-100 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-6 h-6 rounded-full bg-gray-900 flex items-center justify-center flex-shrink-0 mt-0.5">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-gray-900 text-sm">{savedForm.formName || 'Your form'} is live</p>
              <p className="text-xs text-gray-600 mt-0.5">Hosted by {savedForm.hostedBy || 'you'} · Share the link below.</p>
            </div>
          </div>
          <div className="flex gap-2 flex-shrink-0">
            <button type="button" onClick={() => openBuilder(activeIdx)}
              className="flex-shrink-0 px-4 py-2.5 rounded-lg border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors">Edit Form</button>
            <button type="button" onClick={async () => {
              setShowingResponses(true);
              setLoadingResponses(true);
              setResponses(null);
              const slug = toSlug(savedForm.formName || event.name || 'form');
              const data = await api.getPortalFormResponses(slug);
              setResponses(data);
              setLoadingResponses(false);
            }}
              className="flex-shrink-0 px-4 py-2.5 rounded-lg border-2 border-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors">
              View Responses
            </button>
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
