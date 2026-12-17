import type {
  CandidateApplication,
  RajasthanOpportunities,
  SkillProfile,
  SupportedLang,
  TradeQuestion
} from '../types/profile';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

async function requestJson<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 5000, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(headers || {})
      }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

export const apiClient = {
  async checkHealth(): Promise<{ ok: boolean; candidatesCount: number; applicationsCount: number }> {
    return requestJson('/api/health', { timeoutMs: 2200 });
  },

  async getOpportunities(): Promise<RajasthanOpportunities> {
    return requestJson('/api/opportunities', { timeoutMs: 2500 });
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
