/**
 * Lokeet API Client
 * Handles all backend API calls
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'https://web-production-5630.up.railway.app/v1';

export interface User {
  id: string;
  email: string;
  display_name?: string;
  username?: string;
  zip_code?: string;
  birthday?: string;
  collections?: Array<{ name: string; color: string }>;
  avatar_color?: string;
}

export interface Save {
  id: string;
  user_id: string;
  platform: string;
  url: string;
  content: string;
  images: string[];
  author: string;
  event_name?: string;
  venue_name?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  city?: string;
  state?: string;
  coordinates?: { lat: number; lng: number };
  event_date?: string;
  event_end_date?: string;
  event_extra_dates?: string[];
  start_time?: string;
  end_time?: string;
  event_type?: string;
  tags: string[];
  category?: string;
  ai_processed: boolean;
  confidence_score: number;
  saved_at: string;
}

export interface PortalEvent {
  id: string;
  name: string;
  address: string;
  city: string;
  state?: string;
  date: string;
  end_date?: string;
  recurring: string;
  category?: string;
  tags?: string[];
  created_at: string;
}

export interface RsvpFormConfig {
  formName: string;
  description?: string;
  hostedBy: string;
  nameFieldLabel: string;
  submitButtonText?: string;
  confirmationHeader: string;
  confirmationSubheader: string;
  confirmationSignature: string;
  fields: { id: string; label: string; required: boolean; type?: string; options?: string[] }[];
  createdAt: string;
  // Present when this form is synced from an external provider (currently only Google Forms)
  // rather than hosted/collected by Lokeet directly. The Lokeet-only fields above are
  // meaningless for these forms but stay populated with harmless defaults to satisfy the type.
  source?: 'google';
  google_form_id?: string;
  slug?: string;
}

export interface GoogleFormSummary {
  id: string;
  name: string;
  modified_time?: string;
}

class LokeetAPI {
  // Routes storage to localStorage (remember me) or sessionStorage (session only).
  private store(): Storage {
    if (typeof window === 'undefined') return localStorage;
    return localStorage.getItem('lokeet_remember') === 'true'
      ? localStorage
      : sessionStorage;
  }

  private getItem(key: string): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(key) ?? sessionStorage.getItem(key);
  }

  private removeItem(key: string): void {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }

  private getAuthHeaders(): HeadersInit {
    const token = this.getItem('lokeet_session');
    return {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
  }

  // Exchange the stored refresh token for a fresh access token. Returns the new
  // token on success, or null. Only clears the session when the refresh token
  // is definitively rejected (not on transient/5xx/network errors).
  private async refreshSession(): Promise<string | null> {
    const refreshToken = this.getItem('lokeet_refresh');
    if (!refreshToken) return null;

    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken })
      });

      if (res.status >= 500) return null; // transient — keep session

      const data = await res.json();

      if (data.success && data.session?.access_token) {
        this.store().setItem('lokeet_session', data.session.access_token);
        if (data.session.refresh_token) {
          this.store().setItem('lokeet_refresh', data.session.refresh_token);
        }
        if (data.user) {
          this.store().setItem('lokeet_user', JSON.stringify(data.user));
        }
        return data.session.access_token;
      }

      // Refresh token invalid/expired — clear the dead session.
      this.removeItem('lokeet_session');
      this.removeItem('lokeet_refresh');
      this.removeItem('lokeet_user');
      return null;
    } catch {
      return null; // network error — transient, keep session
    }
  }

  // fetch() wrapper that attaches auth headers and, on a 401, transparently
  // refreshes the access token and retries the request once.
  private async authedFetch(url: string, options: RequestInit = {}): Promise<Response> {
    let res = await fetch(url, {
      ...options,
      headers: { ...this.getAuthHeaders(), ...(options.headers || {}) }
    });

    if (res.status === 401) {
      const newToken = await this.refreshSession();
      if (newToken) {
        res = await fetch(url, {
          ...options,
          headers: { ...this.getAuthHeaders(), ...(options.headers || {}) }
        });
      }
    }

    return res;
  }

  // Auth endpoints
  async signup(email: string, password: string, rememberMe = false) {
    localStorage.setItem('lokeet_remember', rememberMe ? 'true' : 'false');
    const res = await fetch(`${API_BASE}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      // Error responses carry internal details, not a message for users
      return {
        success: false,
        error: res.status === 429
          ? 'Too many signup attempts. Please wait a few minutes and try again.'
          : res.status >= 500
            ? 'Account creation is temporarily unavailable because of a problem on our end. Your details are fine. Please try again later.'
            : 'Please check your email and password and try again.',
      };
    }

    if (data.success && data.session?.access_token) {
      this.store().setItem('lokeet_session', data.session.access_token);
      if (data.session.refresh_token) {
        this.store().setItem('lokeet_refresh', data.session.refresh_token);
      }
      this.store().setItem('lokeet_user', JSON.stringify(data.user));
    }

    return data;
  }

  async login(email: string, password: string, rememberMe = false) {
    localStorage.setItem('lokeet_remember', rememberMe ? 'true' : 'false');
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();

    if (data.success && data.session?.access_token) {
      this.store().setItem('lokeet_session', data.session.access_token);
      if (data.session.refresh_token) {
        this.store().setItem('lokeet_refresh', data.session.refresh_token);
      }
      this.store().setItem('lokeet_user', JSON.stringify(data.user));
    }

    return data;
  }

  private async postPasswordRequest(path: string, body: object): Promise<{ success: boolean; error?: string }> {
    const res = await fetch(`${API_BASE}/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      return { success: false, error: 'Something went wrong on our end. Please try again later.' };
    }
    return res.json();
  }

  // Emails a reset link that opens /reset-password
  requestPasswordReset(email: string) {
    return this.postPasswordRequest('forgot-password', { email });
  }

  // accessToken comes from the emailed reset link
  resetPassword(accessToken: string, password: string) {
    return this.postPasswordRequest('reset-password', { access_token: accessToken, password });
  }

  async logout() {
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: this.getAuthHeaders()
      });
    } finally {
      this.removeItem('lokeet_session');
      this.removeItem('lokeet_refresh');
      this.removeItem('lokeet_user');
      localStorage.removeItem('lokeet_remember');
    }
  }

  async verifySession(): Promise<{ valid: boolean; user?: User }> {
    try {
      let res = await fetch(`${API_BASE}/auth/verify`, {
        method: 'POST',
        headers: this.getAuthHeaders()
      });
      let data = await res.json();

      // /auth/verify returns 200 {valid:false} on an expired token (not 401),
      // so authedFetch can't catch it — refresh and re-verify once here.
      if (!data.valid) {
        const newToken = await this.refreshSession();
        if (newToken) {
          res = await fetch(`${API_BASE}/auth/verify`, {
            method: 'POST',
            headers: this.getAuthHeaders()
          });
          data = await res.json();
        }
      }

      return data;
    } catch {
      return { valid: false };
    }
  }

  // Profile endpoints
  async getProfile(): Promise<User | null> {
    const res = await this.authedFetch(`${API_BASE}/user/profile`);

    if (!res.ok) return null;

    const data = await res.json();
    return data.profile;
  }

  async updateProfile(updates: Partial<User>) {
    const res = await this.authedFetch(`${API_BASE}/user/profile`, {
      method: 'PUT',
      body: JSON.stringify(updates)
    });

    const data = await res.json();

    if (res.ok) {
      // Keep local user object in sync so getCurrentUser() reflects the update immediately
      const current = this.getCurrentUser();
      if (current) {
        this.store().setItem('lokeet_user', JSON.stringify({ ...current, ...updates }));
      }
    }

    return res.ok ? data : { success: false, error: data.detail || 'Failed to update profile' };
  }

  async checkUsernameAvailability(username: string): Promise<boolean> {
    const res = await this.authedFetch(`${API_BASE}/user/username/check?username=${encodeURIComponent(username)}`);

    const data = await res.json();
    return data.available;
  }

  async getPublicProfile(username: string): Promise<User | null> {
    try {
      const res = await fetch(`${API_BASE}/user/profile/${username}`);

      if (!res.ok) return null;

      const data = await res.json();
      return data.profile;
    } catch {
      return null;
    }
  }

  // Saves endpoints
  async getSaves(): Promise<Save[]> {
    const res = await this.authedFetch(`${API_BASE}/user/saves`);

    if (!res.ok) return [];

    const data = await res.json();
    return data.saves || [];
  }

  async createSave(save: {
    platform: string;
    url: string;
    content: string;
    images?: string[];
    author: string;
    category?: string;
    event_type?: string;
    tags?: string[];
    city?: string;
    state?: string;
    event_name?: string;
    venue_name?: string;
    address?: string;
    event_date?: string;
    event_end_date?: string;
    event_extra_dates?: string[];
  }): Promise<Save | null> {
    const res = await this.authedFetch(`${API_BASE}/user/saves`, {
      method: 'POST',
      body: JSON.stringify(save)
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('[createSave] failed', res.status, errText);
      return null;
    }

    const data = await res.json();
    return data.item;
  }

  async updateSave(id: string, updates: Partial<Save>) {
    const res = await this.authedFetch(`${API_BASE}/user/saves/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });

    return await res.json();
  }

  async deleteSave(id: string) {
    const res = await this.authedFetch(`${API_BASE}/user/saves/${id}`, {
      method: 'DELETE'
    });

    return await res.json();
  }

  async fetchMeta(url: string): Promise<{ author: string; content: string }> {
    try {
      const res = await this.authedFetch(
        `${API_BASE}/fetch-meta?url=${encodeURIComponent(url)}`
      );
      if (!res.ok) return { author: '', content: '' };
      return await res.json();
    } catch {
      return { author: '', content: '' };
    }
  }

  // Share endpoints
  async shareCategory(category: string, items: Save[]) {
    const res = await this.authedFetch(`${API_BASE}/share`, {
      method: 'POST',
      body: JSON.stringify({ category, items })
    });

    return await res.json();
  }

  async getSharedList(shareId: string) {
    const res = await fetch(`${API_BASE}/api/share/${shareId}`);
    return await res.json();
  }

  async getPortalEvents(): Promise<PortalEvent[]> {
    try {
      const res = await this.authedFetch(`${API_BASE}/portal/events`);
      if (!res.ok) return [];
      const data = await res.json();
      return data.events || [];
    } catch { return []; }
  }

  async savePortalEvents(events: PortalEvent[]): Promise<void> {
    try {
      await this.authedFetch(`${API_BASE}/portal/events`, {
        method: 'PUT',
        body: JSON.stringify({ events }),
      });
    } catch {}
  }

  async getPublicPortalEvents(username: string): Promise<PortalEvent[]> {
    try {
      const base = API_BASE.replace('/v1', '');
      const res = await fetch(`${base}/public/portal/${username}`);
      if (!res.ok) return [];
      const data = await res.json();
      return data.events || [];
    } catch { return []; }
  }

  async savePortalForm(slug: string, config: RsvpFormConfig): Promise<{ success: boolean }> {
    try {
      const res = await this.authedFetch(`${API_BASE}/portal/forms/${encodeURIComponent(slug)}`, {
        method: 'PUT',
        body: JSON.stringify({ config }),
      });
      if (!res.ok) return { success: false };
      return await res.json();
    } catch { return { success: false }; }
  }

  async getPortalFormResponses(slug: string): Promise<Record<string, string>[]> {
    try {
      const res = await this.authedFetch(`${API_BASE}/portal/forms/${encodeURIComponent(slug)}/responses`);
      if (!res.ok) return [];
      const data = await res.json();
      return data.responses || [];
    } catch { return []; }
  }

  async getPublicPortalForm(username: string, slug: string): Promise<RsvpFormConfig | null> {
    try {
      const base = API_BASE.replace('/v1', '');
      const res = await fetch(`${base}/public/forms/${username}/${encodeURIComponent(slug)}`);
      if (!res.ok) return null;
      const data = await res.json();
      return data.config || null;
    } catch { return null; }
  }

  async submitPortalFormResponse(username: string, slug: string, values: Record<string, string>): Promise<{ success: boolean }> {
    try {
      const base = API_BASE.replace('/v1', '');
      const res = await fetch(`${base}/public/forms/${username}/${encodeURIComponent(slug)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values }),
      });
      if (!res.ok) return { success: false };
      return await res.json();
    } catch { return { success: false }; }
  }

  async submitUninstallFeedback(reason: string, details?: string): Promise<{ success: boolean }> {
    try {
      const res = await fetch(`${API_BASE}/uninstall-feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, details }),
      });
      if (!res.ok) return { success: false };
      return await res.json();
    } catch { return { success: false }; }
  }

  // Integrations endpoints
  async getIntegrationsStatus(): Promise<{ google: boolean }> {
    try {
      const res = await this.authedFetch(`${API_BASE}/integrations/status`);
      if (!res.ok) return { google: false };
      return await res.json();
    } catch { return { google: false }; }
  }

  async connectGoogleIntegration(): Promise<{ auth_url: string | null }> {
    try {
      const res = await this.authedFetch(`${API_BASE}/integrations/google/connect`);
      if (!res.ok) return { auth_url: null };
      return await res.json();
    } catch { return { auth_url: null }; }
  }

  async disconnectGoogleIntegration(): Promise<{ success: boolean }> {
    try {
      const res = await this.authedFetch(`${API_BASE}/integrations/google/disconnect`, { method: 'POST' });
      if (!res.ok) return { success: false };
      return await res.json();
    } catch { return { success: false }; }
  }

  async listGoogleForms(): Promise<{ forms: GoogleFormSummary[]; error?: string }> {
    try {
      const res = await this.authedFetch(`${API_BASE}/integrations/google/forms`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return { forms: [], error: data.detail || 'Failed to load Google Forms' };
      }
      return await res.json();
    } catch { return { forms: [], error: 'Failed to load Google Forms' }; }
  }

  async linkGoogleForm(formId: string): Promise<{
    success: boolean;
    slug?: string;
    title?: string;
    description?: string;
    fields?: { id: string; label: string; type?: string }[];
    responses_synced?: number;
    error?: string;
  }> {
    try {
      const res = await this.authedFetch(`${API_BASE}/integrations/google/forms/${encodeURIComponent(formId)}/link`, { method: 'POST' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return { success: false, error: data.detail || 'Failed to link form' };
      }
      return await res.json();
    } catch { return { success: false, error: 'Failed to link form' }; }
  }

  // Helper methods
  isAuthenticated(): boolean {
    return !!this.getItem('lokeet_session');
  }

  getCurrentUser(): User | null {
    const userStr = this.getItem('lokeet_user');
    if (!userStr) return null;

    try {
      return JSON.parse(userStr);
    } catch {
      return null;
    }
  }
}

export const api = new LokeetAPI();
