export type SupportedLang = 'hi-IN' | 'en-IN' | 'hinglish';

export type KnowledgeLevel = 'beginner' | 'intermediate' | 'advanced';

export interface UserAccount {
  userId: string;
  name: string;
  phoneOrEmail: string;
  tradeKey: string;
  district: string;
  experienceYears: number;
  knowledgeLevel: KnowledgeLevel;
  knownSkills: string[];
  createdAt: string;
}

export interface RadarPoint {
  skill: string;
  current: number;
  required: number;
  boostOnCertId?: string;
}

export interface MicroCert {
  id: string;
  title: string;
  provider: string;
  duration: string;
  cost: string;
  readinessBoost: number;
  salaryBoost: number;
  unlocksSkills: string[];
}

export interface GreenJob {
  id: string;
  title: string;
  company: string;
  location: string;
  district: string;
  salary: string;
  type: string;
  minReadiness: number;
}

export interface ScoreBreakdown {
  matchedWeight: number;
  totalWeight: number;
  formula: string;
}

export interface ExtractedEntities {
  tradeKey: string;
  tradeLabel: string;
  education: string;
  experienceYears: number;
  detectedSkills: string[];
  district: string;
  extractorSource: 'gemini' | 'groq' | 'rule-engine';
}

export interface SkillProfile {
  candidateId: string;
  passportId: string;
  userId?: string;
  workerName?: string;
  workerPhone?: string;
  selectedCertIds?: string[];
  tradeKey: string;
  location: string;
  experienceYears: number;
  knowledgeLevel?: KnowledgeLevel;
  qualification: string;
  currentTrack: string;
  currentSalary: number;
  matchedRole: string;
  scgjCode: string;
  projectedSalary: number;
  baseReadiness: number;
  readinessScore: number;
  verificationLevel: 'Self-Reported' | 'Level 1 Verified';
  verificationBonus: number;
  trainingCenter: string;
  summaryEn: string;
  summaryHi: string;
  summaryHinglish: string;
  verifiedSkills: string[];
  missingSkills: string[];
  radarData: RadarPoint[];
  microCerts: MicroCert[];
  matchedJobs: GreenJob[];
  scoreBreakdown: ScoreBreakdown;
  extracted: ExtractedEntities;
}

export interface TradeQuestion {
  id: string;
  questionEn: string;
  questionHi: string;
  options: {
    id: string;
    labelEn: string;
    labelHi: string;
  }[];
}

export interface CandidateApplication {
  id: string;
  candidateId: string;
  passportId: string;
  candidateName: string;
  phone: string;
  tradeKey: string;
  tradeLabel: string;
  district: string;
  jobId: string;
  company: string;
  role: string;
  salary: string;
  readiness: number;
  verified: boolean;
  verificationLevel: 'Self-Reported' | 'Level 1 Verified';
  status: 'Applied' | 'Shortlisted' | 'Interview Scheduled';
  appliedAt: string;
}

export interface PendingOfflineApplication {
  localId: string;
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
  queuedAt: string;
}

export interface RajasthanOpportunities {
  avgPayJumpPercent: number;
  openGreenRoles: number;
  tradesSupported: number;
  candidatesAnalyzed: number;
  verifiedWorkers: number;
  applicationsCount: number;
  topDistricts: {
    name: string;
    openRoles: number;
    focus: string;
  }[];
}

export interface CatalogTradeSummary {
  tradeKey: string;
  tradeLabel: string;
  matchedRole: string;
  scgjCode: string;
  projectedSalary: number;
  requiredSkills?: string[];
}

export interface BackendCatalog {
  districts: string[];
  trades: CatalogTradeSummary[];
}
