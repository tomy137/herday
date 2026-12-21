import i18n from '../i18n';
import { Capacitor } from '@capacitor/core';

const API_BASE = Capacitor.isNativePlatform()
  ? (import.meta.env.VITE_API_URL_NATIVE || 'http://localhost:8000/api')
  : (import.meta.env.VITE_API_URL || '/api');

const IS_NATIVE = Capacitor.isNativePlatform();
const ACCESS_KEY = 'herday.access_token';
const REFRESH_KEY = 'herday.refresh_token';

// Native (Capacitor WKWebView) can't rely on cross-origin cookies, so we store
// tokens client-side and send them via Authorization header.
export const tokenStorage = {
  get access(): string | null {
    return IS_NATIVE ? localStorage.getItem(ACCESS_KEY) : null;
  },
  get refresh(): string | null {
    return IS_NATIVE ? localStorage.getItem(REFRESH_KEY) : null;
  },
  set(access: string, refresh: string | null) {
    if (!IS_NATIVE) return;
    localStorage.setItem(ACCESS_KEY, access);
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear() {
    if (!IS_NATIVE) return;
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let isRefreshing = false;

async function rawFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };
  const access = tokenStorage.access;
  if (access && !mergedHeaders.Authorization) {
    mergedHeaders.Authorization = `Bearer ${access}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...rest,
    headers: mergedHeaders,
  });

  if (!response.ok) {
    throw new ApiError(response.status, await response.text());
  }

  if (response.status === 204) return undefined as T;
  return response.json();
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  try {
    return await rawFetch<T>(path, options);
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;

    // Don't try to refresh auth endpoints
    if (path.startsWith('/auth/')) throw err;

    // Avoid concurrent refresh attempts
    if (isRefreshing) throw err;

    isRefreshing = true;
    try {
      const refreshBody = tokenStorage.refresh
        ? JSON.stringify({ refresh_token: tokenStorage.refresh })
        : undefined;
      const tokens = await rawFetch<TokenResponse>('/auth/refresh', {
        method: 'POST',
        body: refreshBody,
      });
      tokenStorage.set(tokens.access_token, tokens.refresh_token ?? tokenStorage.refresh);
    } catch {
      isRefreshing = false;
      tokenStorage.clear();
      throw new ApiError(401, 'Not authenticated');
    }
    isRefreshing = false;

    // Retry original request once
    return rawFetch<T>(path, options);
  }
}

export const api = {
  auth: {
    sendMagicLink: (email: string) =>
      request('/auth/magic-link', { method: 'POST', body: JSON.stringify({ email, locale: i18n.language }) }),
    verify: async (token: string, email: string) => {
      const res = await request<TokenResponse>('/auth/verify', {
        method: 'POST',
        body: JSON.stringify({ token, email }),
      });
      tokenStorage.set(res.access_token, res.refresh_token ?? null);
      return res;
    },
    logout: async () => {
      try {
        await request('/auth/logout', { method: 'POST' });
      } finally {
        tokenStorage.clear();
      }
    },
  },
  events: {
    list: (skip = 0, limit = 50) =>
      request<{ items: Event[]; total: number }>(`/events?skip=${skip}&limit=${limit}`),
    create: (data: { event_type: string; event_date: string; metadata?: Record<string, unknown>; confidence?: number }) =>
      request<Event>('/events', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: { event_date: string }) =>
      request<Event>(`/events/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    delete: (id: string) =>
      request(`/events/${id}`, { method: 'DELETE' }),
  },
  cycles: {
    list: () => request<Cycle[]>('/cycles'),
    /** Log a past period nobody entered at the time; null end = presumed. */
    addPeriod: (data: { start_date: string; end_date: string | null }) =>
      request<Cycle[]>('/cycles', { method: 'POST', body: JSON.stringify(data) }),
    /** First and last day of a period, in one go; null end = presumed. */
    updatePeriod: (startDate: string, data: { start_date: string; end_date: string | null }) =>
      request<Cycle[]>(`/cycles/${startDate}`, { method: 'PUT', body: JSON.stringify(data) }),
    /** Last day (included) of the period begun on `start`; null = presumed again. */
    setPeriodEnd: (start: string, end: string | null) =>
      request<Cycle[]>(`/cycles/${start}/period-end`, { method: 'PUT', body: JSON.stringify({ end_date: end }) }),
  },
  phases: {
    today: () => request<PhaseInfo>('/phases/today'),
    calendar: (month: string) => request<{ days: CalendarDay[] }>(`/phases/calendar?month=${month}`),
  },
  journal: {
    today: () => request<JournalEntry>('/journal/today'),
    get: (date: string) => request<JournalEntry>(`/journal/${date}`),
    upsert: (date: string, draft: JournalDraft) =>
      request<JournalEntry>(`/journal/${date}`, { method: 'PUT', body: JSON.stringify(draft) }),
    list: (offset = 0, limit = 50) =>
      request<{ items: JournalEntry[]; total: number }>(`/journal?offset=${offset}&limit=${limit}`),
    /** What the partner shared (never their personal notes). */
    shared: (offset = 0, limit = 50) =>
      request<{ items: SharedJournalEntry[]; total: number }>(`/journal/shared?offset=${offset}&limit=${limit}`),
  },
  echoes: {
    current: () => request<EchoAggregate>('/echoes/current'),
    forPhase: (phase: string) => request<EchoAggregate>(`/echoes/${phase}`),
  },
  space: {
    get: () => request<SpaceStatus>('/space'),
    setRole: (role: SpaceRole) =>
      request<SpaceStatus>('/space/role', { method: 'POST', body: JSON.stringify({ role }) }),
    invite: (email: string) =>
      request<SpaceStatus>('/space/invite', { method: 'POST', body: JSON.stringify({ email }) }),
    inviteInfo: (token: string) => request<InviteInfo>(`/invite/${encodeURIComponent(token)}`),
    /** What each side logged; null when there is nothing to choose. */
    inviteHistories: (token: string) =>
      request<InviteHistories | null>(`/invite/${encodeURIComponent(token)}/histories`),
    accept: (token: string, keep?: HistoryChoice) =>
      request(`/invite/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        body: JSON.stringify(keep ? { keep } : {}),
      }),
    /** One-click: the link alone accepts and signs the invitee in (no code). */
    acceptAndLogin: async (token: string, keep?: HistoryChoice) => {
      const res = await request<TokenResponse>(`/invite/${encodeURIComponent(token)}/accept-and-login`, {
        method: 'POST',
        body: JSON.stringify(keep ? { keep } : {}),
      });
      tokenStorage.set(res.access_token, res.refresh_token ?? null);
      return res;
    },
    decline: (token: string) =>
      request(`/invite/${encodeURIComponent(token)}/decline`, { method: 'POST' }),
    resolveImport: (action: 'import' | 'discard') =>
      request<SpaceStatus>('/space/import', { method: 'POST', body: JSON.stringify({ action }) }),
    removeMember: (id: string) => request<SpaceStatus>(`/space/members/${id}`, { method: 'DELETE' }),
    leave: () => request('/space/leave', { method: 'POST' }),
    export: () => request<Record<string, unknown>>('/space/export'),
  },
  wellbeing: {
    due: () => request<{ due: boolean; item: number | null }>('/wellbeing/due'),
    /** `yes: null` = « plus tard »: the same question comes back in a few days.
     *  `help`: her answers so far add up to an alert (they are never sent back). */
    answer: (item: number, yes: boolean | null) =>
      request<{ help: boolean }>('/wellbeing', { method: 'POST', body: JSON.stringify({ item, yes }) }),
    erase: () => request('/wellbeing/history', { method: 'DELETE' }),
    prefs: () => request<{ enabled: boolean }>('/wellbeing/prefs'),
    setPrefs: (enabled: boolean) =>
      request<{ enabled: boolean }>('/wellbeing/prefs', { method: 'PUT', body: JSON.stringify({ enabled }) }),
  },
  users: {
    me: () => request<User>('/users/me'),
    update: (data: UserUpdate) =>
      request<User>('/users/me', { method: 'PATCH', body: JSON.stringify(data) }),
    delete: () => request('/users/me', { method: 'DELETE' }),
  },
  calendar: {
    get: () => request<CalendarSubscription>('/calendar/subscription'),
    enable: () => request<CalendarSubscription>('/calendar/subscription/enable', { method: 'POST' }),
    rotate: () => request<CalendarSubscription>('/calendar/subscription/rotate', { method: 'POST' }),
    setLabels: (labels_mode: CalendarLabelsMode) =>
      request<CalendarSubscription>('/calendar/subscription', {
        method: 'PATCH',
        body: JSON.stringify({ labels_mode }),
      }),
    disable: () => request<CalendarSubscription>('/calendar/subscription', { method: 'DELETE' }),
    setPartner: (allowed: boolean) =>
      request<CalendarSubscription>('/calendar/partner', { method: 'PUT', body: JSON.stringify({ allowed }) }),
  },
  beta: {
    config: () => request<BetaConfig>('/beta/config'),
    signup: (data: BetaSignup) =>
      request<BetaSignupResult>('/beta/signup', { method: 'POST', body: JSON.stringify(data) }),
  },
};

/** What /welcome can promise before the sign-up; the links themselves come with it. */
export interface BetaConfig {
  testflight_available: boolean;
  android_apk_available: boolean;
}

export interface BetaSignupResult {
  detail: string;
  /** Personal APK link (carries the tester's token). */
  download_url: string | null;
  testflight_url: string | null;
}

export type BetaPlatform = 'ios' | 'android';

export interface BetaSignup {
  first_name: string;
  email: string;
  platform: BetaPlatform;
  source?: string;
  message?: string;
  /** Honeypot, always empty for humans. */
  website?: string;
}

// Types
export interface TokenResponse {
  access_token: string;
  refresh_token: string | null;
  token_type: string;
}

export interface Event {
  id: string;
  event_type: string;
  event_date: string;
  metadata: Record<string, unknown> | null;
  confidence: number;
  created_at: string;
}

export interface Cycle {
  id: string;
  start_date: string;
  end_date: string | null;
  period_duration: number | null;
  /** False: presumed duration, nobody entered the last day. */
  period_known: boolean;
  cycle_length: number | null;
  /** False: cycle in progress, or filled in over a missed log. */
  length_known: boolean;
  source: string;
  confidence: number;
  created_at: string;
}

export interface PhaseInfo {
  phase: string;
  day_in_cycle: number;
  cycle_length: number;
  confidence: number;
  system_state: string;
  next_period_in: number | null;
  phase_ends_in: number | null;
  /** This cycle's period (presumed unless period_known), then the next one's. */
  period_duration: number;
  period_known: boolean;
  next_period_duration: number;
  /** Start of the cycle in progress; null once overdue. */
  cycle_start: string | null;
  /** Estimated dates, then the margin of the next period; null once the cycle is overdue. */
  fertile_from: string | null;
  fertile_to: string | null;
  ovulation_date: string | null;
  next_period_date: string | null;
  next_period_from: string | null;
  next_period_to: string | null;
  tips: string[];
  parent_phase: string | null;
}

export interface CalendarDay {
  date: string;
  phase: string | null;
  confidence: number;
  events: string[];
  day_in_cycle: number | null;
  period_duration: number | null;
  /** Real length of a finished cycle, predicted one otherwise. */
  cycle_length: number | null;
  fertile: boolean;
  /** The estimated ovulation day. */
  ovulation_day: boolean;
  /** Bleeding day of a logged period, as opposed to a projected one. */
  period_logged: boolean;
  parent_phase: string | null;
  has_journal: boolean;
  /** The partner shared a note that day. */
  has_partner_journal: boolean;
}

export type TransparencyStatus = 'not_yet' | 'told_soon' | 'told_already';

export type CalendarLabelsMode = 'explicit' | 'discreet';

export interface CalendarSubscription {
  enabled: boolean;
  labels_mode: CalendarLabelsMode;
  feed_url: string | null;
  webcal_url: string | null;
  /** False for a partner until she turns the export on. */
  available: boolean;
  /** Hers only: whether it is on for her partner. */
  partner_allowed: boolean | null;
}

export interface User {
  id: string;
  email: string;
  locale: string;
  transparency_status: TransparencyStatus;
  transparency_accepted_at: string | null;
  partner_nickname: string | null;
  partner_pronouns: Pronouns;
  expertise_level: ExpertiseLevel | null;
  contraception: Contraception | null;
  created_at: string;
  /** Couple space: null until chosen at onboarding. */
  role: SpaceRole | null;
  is_owner: boolean;
  /** A declined invitation stays "pending" — never revealed. */
  consent_status: 'pending' | 'granted';
  /** Observer without consent past the grace period: cycle data is off-limits. */
  locked: boolean;
  grace_until: string | null;
}

/** Both histories together, or only the invited person's (the other is set aside). */
export type HistoryChoice = 'both' | 'mine';

export interface HistorySummary {
  count: number;
  first: string;
  last: string;
}

export interface InviteHistories {
  yours: HistorySummary;
  theirs: HistorySummary;
  /** Dates only the partner logged. */
  added: number;
}

export type SpaceRole = 'menstruating' | 'observer';

export interface SpaceMember {
  id: string;
  email: string;
  role: SpaceRole | null;
  is_me: boolean;
  /** Since when this person uses the app (YYYY-MM-DD). */
  since: string;
}

export interface SpaceStatus {
  role: SpaceRole | null;
  is_owner: boolean;
  consent_status: 'pending' | 'granted';
  locked: boolean;
  grace_until: string | null;
  members: SpaceMember[];
  invite: { email: string; role: SpaceRole; sent_at: string | null; can_resend: boolean } | null;
  import_candidate_cycles: number | null;
}

export interface InviteInfo {
  inviter_email: string | null;
  invitee_email: string;
  invitee_role: SpaceRole;
  /** Date the inviter started using the app (YYYY-MM-DD). */
  inviter_since: string | null;
}

export type Pronouns = 'elle' | 'il' | 'iel';
export type ExpertiseLevel = 'decouverte' | 'bases' | 'expert';
/** « oui » is the former answer, without the method. */
export type Contraception =
  | 'non' | 'pilule_combinee' | 'pilule_progestative' | 'sterilet_hormonal' | 'implant' | 'oui' | 'inconnu';

export interface UserUpdate {
  locale?: string;
  transparency_status?: TransparencyStatus;
  /** Empty string clears the nickname. */
  partner_nickname?: string;
  partner_pronouns?: Pronouns;
  expertise_level?: ExpertiseLevel;
  contraception?: Contraception;
}

export interface JournalDraft {
  pastilles: string[];
  free_text: string | null;
  helpful: string | null;
  not_helpful: string | null;
  /** Only the author ever sees it. */
  private_note: string | null;
}

export interface SharedJournalEntry {
  entry_date: string;
  author_role: SpaceRole | null;
  pastilles: string[];
  free_text: string | null;
  helpful: string | null;
  not_helpful: string | null;
}

export interface JournalEntry extends JournalDraft {
  entry_date: string;
  /** Written before couple mode: never shared. */
  created_at: string | null;
  updated_at: string | null;
  /** What the partner shared for the same day (single-day routes). */
  partner?: SharedJournalEntry | null;
}

export interface EchoOccurrence {
  cycle_start: string;
  day_from: number;
  day_to: number;
  note: string | null;
}

export interface FrequencyItem {
  pastille: string;
  count: number;
  total: number;
}

export interface EchoAggregate {
  parent_phase: string;
  sub_phases: string[];
  history: EchoOccurrence[];
  helpful: string[];
  not_helpful: string[];
  frequent: FrequencyItem[];
  /** Same memory from what the partner shared, kept apart; null when nothing. */
  partner?: EchoAggregate | null;
}

export { ApiError };
