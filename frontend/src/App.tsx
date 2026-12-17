import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Leaf, WifiOff } from 'lucide-react';
import ErrorBoundary from './components/ErrorBoundary';
import VoiceOrb from './components/VoiceOrb';
import SkillDashboard from './components/SkillDashboard';
import EmployerPortal from './components/EmployerPortal';
import { apiClient } from './services/apiClient';
import { flushOfflineQueue, getPendingApplications } from './utils/offlineQueue';
import { stopSpeaking } from './utils/voice';
import type {
  PendingOfflineApplication,
  RajasthanOpportunities,
  SkillProfile,
  SupportedLang
} from './types/profile';
import './App.css';

const ACTIVE_PROFILE_KEY = 'greensetu_active_profile';

export default function App() {
  const [workspace, setWorkspace] = useState<'worker' | 'employer'>('worker');
  const [lang, setLang] = useState<SupportedLang>('en-IN');
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [isApiHealthy, setIsApiHealthy] = useState<boolean>(false);
  const [opportunities, setOpportunities] = useState<RajasthanOpportunities | null>(null);
  const [pendingApps, setPendingApps] = useState<PendingOfflineApplication[]>(() =>
    getPendingApplications()
  );

  const [profile, setProfile] = useState<SkillProfile | null>(() => {
    try {
      const raw = window.localStorage.getItem(ACTIVE_PROFILE_KEY);
      return raw ? (JSON.parse(raw) as SkillProfile) : null;
    } catch {
      return null;
    }
  });
  const [isLoading, setIsLoading] = useState(false);
  const [pipelineStep, setPipelineStep] = useState(0);
  const [syncToast, setSyncToast] = useState('');
  const [analyzeError, setAnalyzeError] = useState('');

  const persistProfile = (next: SkillProfile | null) => {
    setProfile(next);
    if (next) {
      window.localStorage.setItem(ACTIVE_PROFILE_KEY, JSON.stringify(next));
    } else {
      window.localStorage.removeItem(ACTIVE_PROFILE_KEY);
    }
  };

  const probeHealthAndFlushQueue = useCallback(async () => {
    if (!navigator.onLine) {
      setIsOnline(false);
      setIsApiHealthy(false);
      return;
    }

    setIsOnline(true);
    try {
      const health = await apiClient.checkHealth();
      setIsApiHealthy(health.ok);

      if (health.ok) {
        apiClient.getOpportunities().then(setOpportunities).catch(() => {});
      }

      if (health.ok && getPendingApplications().length > 0) {
        const { syncedCount, remaining } = await flushOfflineQueue(async (item) => {
          await apiClient.submitApplication({
            candidateId: item.candidateId,
            passportId: item.passportId,
            candidateName: item.candidateName,
            phone: item.phone,
            jobId: item.jobId,
            company: item.company,
            role: item.role,
            salary: item.salary,
            readiness: item.readiness,
            verified: item.verified,
            verificationLevel: item.verificationLevel
          });
        });
        setPendingApps(remaining);
        if (syncedCount > 0) {
          setSyncToast(`Synced ${syncedCount} offline application(s) to Employer Portal.`);
          setTimeout(() => setSyncToast(''), 4000);
        }
      }
    } catch {
      setIsApiHealthy(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncNow = () => {
      void (async () => {
        if (!active) return;
        await probeHealthAndFlushQueue();
      })();
    };

    const initTimer = setTimeout(syncNow, 0);
    window.addEventListener('online', syncNow);
    const handleOffline = () => {
      setIsOnline(false);
      setIsApiHealthy(false);
    };
    window.addEventListener('offline', handleOffline);

    return () => {
      active = false;
      clearTimeout(initTimer);
      window.removeEventListener('online', syncNow);
      window.removeEventListener('offline', handleOffline);
    };
  }, [probeHealthAndFlushQueue]);

  const handleAnalyze = async (spokenText: string, district?: string, experienceYears?: number) => {
    setIsLoading(true);
    setAnalyzeError('');
    setPipelineStep(0);
    stopSpeaking();

    const stepTimer = setInterval(() => {
      setPipelineStep((prev) => (prev < 3 ? prev + 1 : prev));
    }, 260);

    try {
      const result = await apiClient.analyzeTranscript(spokenText, lang, district, experienceYears);
      persistProfile(result);
      setIsApiHealthy(true);
      apiClient.getOpportunities().then(setOpportunities).catch(() => {});
    } catch (err) {
      setAnalyzeError(
        err instanceof Error
          ? err.message
          : 'Backend unreachable. Start backend server on port 5000 and retry.'
      );
    } finally {
      clearInterval(stepTimer);
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    stopSpeaking();
    persistProfile(null);
    setWorkspace('worker');
    setAnalyzeError('');
  };

  return (
    <ErrorBoundary>
      <header className="navbar">
        <div className="navbar-inner">
          <button type="button" className="brand" onClick={handleReset}>
            <div className="brand-icon"><Leaf size={18} /></div>
            <div>
              <strong>GreenSetu</strong>
              <span>Vernacular Green-Collar Skill Bridge</span>
            </div>
          </button>

          <div className="nav-controls">
            <div className="lang-toggle" role="group" aria-label="Language Switcher">
              <button className={lang === 'hi-IN' ? 'active' : ''} onClick={() => setLang('hi-IN')}>
                हिन्दी
              </button>
              <button className={lang === 'hinglish' ? 'active' : ''} onClick={() => setLang('hinglish')}>
                Hinglish
              </button>
              <button className={lang === 'en-IN' ? 'active' : ''} onClick={() => setLang('en-IN')}>
                English
              </button>
            </div>

            <span className={`status-pill ${isOnline && isApiHealthy ? 'online' : 'offline'}`}>
              <span className="status-dot" />
              {!isOnline
                ? 'Offline Mode'
                : isApiHealthy
                  ? 'API Live'
                  : 'Reconnecting...'}
            </span>

            <button
              type="button"
              className="btn-portal-switch"
              onClick={() => setWorkspace((w) => (w === 'worker' ? 'employer' : 'worker'))}
            >
              <span>{workspace === 'worker' ? 'Employer Portal' : 'Worker Voice'}</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {syncToast && <div className="toast-banner" role="status">{syncToast}</div>}

        {(!isOnline || pendingApps.length > 0) && (
          <div className="offline-banner" role="status">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <WifiOff size={16} />
              <span>
                {!isOnline
                  ? 'No internet detected — Applications save locally and auto-sync when 2G/4G returns.'
                  : `${pendingApps.length} queued offline application(s) waiting to sync...`}
              </span>
            </div>
            {isOnline && pendingApps.length > 0 && (
              <button type="button" className="btn-small" onClick={probeHealthAndFlushQueue}>
                Sync Now
              </button>
            )}
          </div>
        )}

        {workspace === 'employer' ? (
          <EmployerPortal lang={lang} />
        ) : !profile ? (
          <>
            <VoiceOrb
              lang={lang}
              opportunities={opportunities}
              onAnalyze={handleAnalyze}
              isLoading={isLoading}
              pipelineStep={pipelineStep}
            />
            {analyzeError && (
              <p className="error-text" style={{ textAlign: 'center', marginTop: '14px' }}>
                {analyzeError}
              </p>
            )}
          </>
        ) : (
          <SkillDashboard
            profile={profile}
            lang={lang}
            isOnline={isOnline}
            pendingApps={pendingApps}
            onPendingChange={setPendingApps}
            onProfileUpdate={persistProfile}
            onReset={handleReset}
          />
        )}
      </main>
    </ErrorBoundary>
  );
}
