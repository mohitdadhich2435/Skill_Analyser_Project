import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Activity, ArrowRight, Award, Leaf, LogIn, LogOut, Mic, UserCheck, UserPlus, WifiOff
} from 'lucide-react';
import ErrorBoundary from './components/ErrorBoundary';
import VoiceOrb from './components/VoiceOrb';
import { apiClient, setStoredUserToken } from './services/apiClient';
import { flushOfflineQueue, getPendingApplications } from './utils/offlineQueue';
import { stopSpeaking } from './utils/voice';
import type {
  BackendCatalog,
  PendingOfflineApplication,
  RajasthanOpportunities,
  SkillProfile,
  SupportedLang,
  UserAccount
} from './types/profile';
import './App.css';

const SkillDashboard = lazy(() => import('./components/SkillDashboard'));
const EmployerPortal = lazy(() => import('./components/EmployerPortal'));
const AuthModal = lazy(() => import('./components/AuthModal'));
const MyCareerTracker = lazy(() => import('./components/MyCareerTracker'));

const ACTIVE_PROFILE_KEY = 'greensetu_active_profile';

export default function App() {
  const [workspace, setWorkspace] = useState<'worker' | 'employer'>('worker');
  const [authView, setAuthView] = useState<'radar' | 'tracker' | 'voice'>('radar');
  const [lang, setLang] = useState<SupportedLang>('en-IN');
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [isApiHealthy, setIsApiHealthy] = useState<boolean>(false);
  const [dbBadge, setDbBadge] = useState<string>('');
  const [opportunities, setOpportunities] = useState<RajasthanOpportunities | null>(null);
  const [catalog, setCatalog] = useState<BackendCatalog | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | null>(null);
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

  // Single fast round-trip bootstrap + offline queue auto-flush
  const probeHealthAndFlushQueue = useCallback(async () => {
    if (!navigator.onLine) {
      setIsOnline(false);
      setIsApiHealthy(false);
      return;
    }

    setIsOnline(true);
    try {
      let cachedCandId: string | undefined;
      try {
        const cached = window.localStorage.getItem(ACTIVE_PROFILE_KEY);
        if (cached) {
          cachedCandId = (JSON.parse(cached) as SkillProfile)?.candidateId;
        }
      } catch {
        // Ignore parse error
      }

      const boot = await apiClient.bootstrap(cachedCandId);
      setIsApiHealthy(boot.ok);
      setDbBadge(boot.dbEngine === 'sqlite-wal' ? 'SQLite Fast' : 'API Live');
      setOpportunities(boot.opportunities);
      setCatalog(boot.catalog);

      if (boot.user) {
        setCurrentUser(boot.user);
      } else {
        setStoredUserToken(null);
        setCurrentUser(null);
      }

      if (boot.profile) {
        persistProfile(boot.profile);
      }

      if (boot.ok && getPendingApplications().length > 0) {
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
    }, 160);

    try {
      const result = await apiClient.analyzeTranscript(spokenText, lang, district, experienceYears);
      persistProfile(result);
      setAuthView('radar');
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
    if (currentUser) {
      setAuthView('voice');
      setWorkspace('worker');
    } else {
      persistProfile(null);
      setWorkspace('worker');
    }
    setAnalyzeError('');
  };

  const handleAuthSuccess = (user: UserAccount, userProfile: SkillProfile) => {
    setCurrentUser(user);
    setAuthModalMode(null);
    setWorkspace('worker');
    setAuthView('radar');
    persistProfile(userProfile);
    apiClient.getOpportunities().then(setOpportunities).catch(() => {});
    setSyncToast(`Welcome ${user.name}! Personal workspace & ${user.knowledgeLevel} Radar Chart unlocked.`);
    setTimeout(() => setSyncToast(''), 3800);
  };

  const handleLogout = () => {
    setStoredUserToken(null);
    setCurrentUser(null);
    setAuthView('radar');
    setWorkspace('worker');
    persistProfile(null);
  };

  return (
    <ErrorBoundary>
      <header className="navbar">
        <div className="navbar-inner">
          <button type="button" className="brand" onClick={handleReset}>
            <div className="brand-icon"><Leaf size={18} /></div>
            <div>
              <strong>GreenSetu</strong>
              <span>
                {currentUser
                  ? `${currentUser.name} • Personal Green Workspace`
                  : 'Vernacular Green-Collar Skill Bridge'}
              </span>
            </div>
          </button>

          {currentUser && workspace === 'worker' && (
            <nav className="auth-nav-tabs" aria-label="Member Workspace Tabs">
              <button
                type="button"
                className={authView === 'radar' ? 'active' : ''}
                onClick={() => setAuthView('radar')}
              >
                <Activity size={14} />
                <span>{lang === 'hi-IN' ? 'मेरा स्किल रडार' : 'My Skill Radar'}</span>
              </button>
              <button
                type="button"
                className={authView === 'tracker' ? 'active' : ''}
                onClick={() => setAuthView('tracker')}
              >
                <Award size={14} />
                <span>{lang === 'hi-IN' ? 'करियर ट्रैकर' : 'My Career Tracker'}</span>
              </button>
              <button
                type="button"
                className={authView === 'voice' ? 'active' : ''}
                onClick={() => setAuthView('voice')}
              >
                <Mic size={14} />
                <span>{lang === 'hi-IN' ? 'नई जांच' : 'Voice Re-Analyze'}</span>
              </button>
            </nav>
          )}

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
                  ? dbBadge || 'API Live'
                  : 'Reconnecting...'}
            </span>

            {currentUser ? (
              <div className="nav-auth-group">
                <span className="user-chip" title={`${currentUser.tradeKey} • ${currentUser.knowledgeLevel}`}>
                  {currentUser.name.split(' ')[0]} ({currentUser.knowledgeLevel})
                </span>
                <button
                  type="button"
                  className="btn-ghost btn-nav-sm"
                  onClick={handleLogout}
                  title="Sign Out"
                >
                  <LogOut size={14} />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <div className="nav-auth-group">
                <button
                  type="button"
                  className="btn-ghost btn-nav-sm"
                  onClick={() => setAuthModalMode('login')}
                >
                  <LogIn size={14} />
                  <span>Login</span>
                </button>
                <button
                  type="button"
                  className="btn-primary btn-nav-sm"
                  onClick={() => setAuthModalMode('register')}
                >
                  <UserPlus size={14} />
                  <span>Sign Up</span>
                </button>
              </div>
            )}

            <button
              type="button"
              className="btn-portal-switch"
              onClick={() => setWorkspace((w) => (w === 'worker' ? 'employer' : 'worker'))}
            >
              <span>{workspace === 'worker' ? 'Employer Portal' : 'Worker View'}</span>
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

        {currentUser && workspace === 'worker' && (
          <div className="member-welcome-strip">
            <div className="member-welcome-left">
              <div className="member-badge-icon"><UserCheck size={17} /></div>
              <div>
                <strong>
                  {lang === 'hi-IN'
                    ? `स्वागत है, ${currentUser.name}`
                    : `Signed in as ${currentUser.name}`}
                </strong>
                <span>
                  {currentUser.district} • {currentUser.experienceYears} yrs •{' '}
                  <em style={{ fontStyle: 'normal', fontWeight: 700, color: 'var(--forest)', textTransform: 'capitalize' }}>
                    {currentUser.knowledgeLevel} capability
                  </em>
                </span>
              </div>
            </div>
            <div className="member-quick-actions">
              {authView !== 'tracker' && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '7px 12px', fontSize: '0.78rem' }}
                  onClick={() => setAuthView('tracker')}
                >
                  <Award size={14} />
                  <span>View Saved History & Applications</span>
                </button>
              )}
              {authView !== 'voice' && (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '7px 12px', fontSize: '0.78rem' }}
                  onClick={() => setAuthView('voice')}
                >
                  <Mic size={14} />
                  <span>Analyze Another Trade</span>
                </button>
              )}
            </div>
          </div>
        )}

        <Suspense fallback={<div className="card" style={{ textAlign: 'center', padding: '32px' }}>Loading view...</div>}>
          {workspace === 'employer' ? (
            <EmployerPortal lang={lang} />
          ) : currentUser && authView === 'tracker' ? (
            <MyCareerTracker
              currentUser={currentUser}
              catalog={catalog}
              lang={lang}
              onOpenProfileOnRadar={(selectedProfile) => {
                persistProfile(selectedProfile);
                setAuthView('radar');
              }}
              onCapabilitiesSaved={(updatedUser, updatedProfile) => {
                setCurrentUser(updatedUser);
                persistProfile(updatedProfile);
                setAuthView('radar');
              }}
            />
          ) : (currentUser && authView === 'voice') || !profile ? (
            <>
              <VoiceOrb
                lang={lang}
                opportunities={opportunities}
                catalog={catalog}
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
              key={profile.candidateId}
              profile={profile}
              currentUser={currentUser}
              lang={lang}
              isOnline={isOnline}
              pendingApps={pendingApps}
              onPendingChange={setPendingApps}
              onProfileUpdate={persistProfile}
              onUserUpdate={setCurrentUser}
              onOpenAuth={() => setAuthModalMode('login')}
              onReset={handleReset}
            />
          )}
        </Suspense>
      </main>

      {authModalMode && (
        <Suspense fallback={null}>
          <AuthModal
            initialMode={authModalMode}
            lang={lang}
            catalog={catalog}
            onClose={() => setAuthModalMode(null)}
            onAuthSuccess={handleAuthSuccess}
          />
        </Suspense>
      )}
    </ErrorBoundary>
  );
}
