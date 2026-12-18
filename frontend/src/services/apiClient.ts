import type {
  BackendCatalog,
  CandidateApplication,
  KnowledgeLevel,
  RajasthanOpportunities,
  SkillProfile,
  SupportedLang,
  TradeQuestion,
  UserAccount
} from '../types/profile';

const CONFIGURED_BASE = import.meta.env.VITE_API_BASE_URL || '';
const DIRECT_BACKEND_FALLBACK = 'http://127.0.0.1:5000';
const AUTH_TOKEN_KEY = 'greensetu_user_token';
let resolvedApiBase: string | null = CONFIGURED_BASE ? CONFIGURED_BASE : null;

export function getStoredUserToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredUserToken(token: string | null): void {
  try {
    if (!token) {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    } else {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 5000, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const token = getStoredUserToken();

  try {
    return await fetch(url, {
      ...rest,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers || {})
      }
    });
  } finally {
    clearTimeout(timer);
  }
}

async function resolveWorkingBase(): Promise<string> {
  if (resolvedApiBase !== null) return resolvedApiBase;

  for (const candidate of ['', DIRECT_BACKEND_FALLBACK]) {
    try {
      const res = await fetchWithTimeout(`${candidate}/api/health`, { timeoutMs: 1800 });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const json = await res.json();
        if (json?.ok) {
          resolvedApiBase = candidate;
          return candidate;
        }
      }
    } catch {
      // Try next candidate
    }
  }

  return '';
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const base = await resolveWorkingBase();
  const res = await fetchWithTimeout(`${base}${path}`, options);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    resolvedApiBase = null;
    throw new Error('Backend API returned non-JSON response');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const apiClient = {
  async bootstrap(candidateId?: string): Promise<{
    ok: boolean;
    dbEngine: string;
    health: { ok: boolean; candidatesCount: number; applicationsCount: number };
    opportunities: RajasthanOpportunities;
    catalog: BackendCatalog;
    demoUsers: UserAccount[];
    user: UserAccount | null;
    profile: SkillProfile | null;
  }> {
    const query = candidateId ? `?candidateId=${encodeURIComponent(candidateId)}` : '';
    return requestJson(`/api/bootstrap${query}`, { timeoutMs: 2500 });
  },

  async checkHealth(): Promise<{ ok: boolean; candidatesCount: number; applicationsCount: number }> {
    return requestJson('/api/health', { timeoutMs: 2200 });
  },

  async getCatalog(): Promise<BackendCatalog> {
    return requestJson('/api/catalog', { timeoutMs: 2500 });
  },

  async getOpportunities(): Promise<RajasthanOpportunities> {
    return requestJson('/api/opportunities', { timeoutMs: 2500 });
  },

  async getDemoUsers(): Promise<UserAccount[]> {
    const res = await requestJson<{ users: UserAccount[] }>('/api/auth/demo-users', {
      timeoutMs: 2500
    });
    return res.users;
  },

  async registerUser(payload: {
    name: string;
    phoneOrEmail: string;
    password: string;
    tradeKey: string;
    district: string;
    experienceYears: number;
    knowledgeLevel: KnowledgeLevel;
    knownSkills: string[];
  }): Promise<{ token: string; user: UserAccount; profile: SkillProfile }> {
    const res = await requestJson<{ token: string; user: UserAccount; profile: SkillProfile }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    setStoredUserToken(res.token);
    return res;
  },

  async loginUser(payload: {
    phoneOrEmail?: string;
    password?: string;
    demoUserId?: string;
  }): Promise<{ token: string; user: UserAccount; profile: SkillProfile }> {
    const res = await requestJson<{ token: string; user: UserAccount; profile: SkillProfile }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    setStoredUserToken(res.token);
    return res;
  },

  async getMe(): Promise<{ user: UserAccount; profile: SkillProfile | null }> {
    return requestJson('/api/auth/me', { timeoutMs: 2500 });
  },

  async getMyHistory(): Promise<{
    user: UserAccount;
    candidates: SkillProfile[];
    applications: CandidateApplication[];
  }> {
    return requestJson('/api/auth/history', { timeoutMs: 3000 });
  },

  async updateUserCapabilities(payload: {
    tradeKey?: string;
    district?: string;
    experienceYears?: number;
    knowledgeLevel?: KnowledgeLevel;
    knownSkills?: string[];
  }): Promise<{ user: UserAccount; profile: SkillProfile }> {
    return requestJson('/api/auth/capabilities', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },

  async analyzeTranscript(
    transcript: string,
    language: SupportedLang,
    district?: string,
    experienceYears?: number
  ): Promise<SkillProfile> {
    return requestJson('/api/analyze', {
      method: 'POST',
      body: JSON.stringify({ transcript, language, district, experienceYears })
    });
  },

  async getCandidate(candidateId: string): Promise<SkillProfile> {
    return requestJson(`/api/candidates/${encodeURIComponent(candidateId)}`, {
      timeoutMs: 2500
    });
  },

  async updateCandidateCerts(
    candidateId: string,
    selectedCertIds: string[]
  ): Promise<SkillProfile> {
    return requestJson(`/api/candidates/${encodeURIComponent(candidateId)}/certs`, {
      method: 'PATCH',
      body: JSON.stringify({ selectedCertIds })
    });
  },

  async getTradeQuestions(tradeKey: string): Promise<TradeQuestion[]> {
    const res = await requestJson<{ questions: TradeQuestion[] }>(
      `/api/verify/${encodeURIComponent(tradeKey)}`
    );
    return res.questions;
  },

  async submitTradeVerification(
    candidateId: string,
    answers: Record<string, string>
  ): Promise<{
    passed: boolean;
    correctCount: number;
    totalQuestions: number;
    verificationLevel: 'Self-Reported' | 'Level 1 Verified';
    verificationBonus: number;
    readinessScore: number;
  }> {
    return requestJson(`/api/candidates/${encodeURIComponent(candidateId)}/verify`, {
      method: 'POST',
      body: JSON.stringify({ answers })
    });
  },

  async submitApplication(payload: {
    candidateId: string;
    passportId: string;
    candidateName: string;
    phone: string;
    jobId: string;
    company: string;
    role: string;
    salary: string;
    readiness: number;
    verified: boolean;
    verificationLevel: 'Self-Reported' | 'Level 1 Verified';
  }): Promise<CandidateApplication> {
    const res = await requestJson<{ application: CandidateApplication }>('/api/applications', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return res.application;
  },

  async getCandidateApplications(candidateId: string): Promise<CandidateApplication[]> {
    const res = await requestJson<{ applications: CandidateApplication[] }>(
      `/api/applications/by-candidate/${encodeURIComponent(candidateId)}`
    );
    return res.applications;
  },

  async getEmployerApplications(verifiedOnly = false): Promise<CandidateApplication[]> {
    const query = verifiedOnly ? '?verifiedOnly=true' : '';
    const res = await requestJson<{ applications: CandidateApplication[] }>(
      `/api/employer/applications${query}`
    );
    return res.applications;
  },

  async updateApplicationStatus(
    appId: string,
    status: CandidateApplication['status']
  ): Promise<CandidateApplication> {
    const res = await requestJson<{ application: CandidateApplication }>(
      `/api/applications/${encodeURIComponent(appId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status })
      }
    );
    return res.application;
  }
};
