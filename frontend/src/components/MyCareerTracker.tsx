import { useEffect, useState, type FormEvent } from 'react';
import {
  Award, Briefcase, CheckCircle2, Clock, RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type {
  BackendCatalog,
  CandidateApplication,
  KnowledgeLevel,
  SkillProfile,
  SupportedLang,
  UserAccount
} from '../types/profile';

interface MyCareerTrackerProps {
  currentUser: UserAccount;
  catalog: BackendCatalog | null;
  lang: SupportedLang;
  onOpenProfileOnRadar: (profile: SkillProfile) => void;
  onCapabilitiesSaved: (user: UserAccount, profile: SkillProfile) => void;
}

export default function MyCareerTracker({
  currentUser,
  catalog,
  lang,
  onOpenProfileOnRadar,
  onCapabilitiesSaved
}: MyCareerTrackerProps) {
  const [candidates, setCandidates] = useState<SkillProfile[]>([]);
  const [applications, setApplications] = useState<CandidateApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingCap, setIsSavingCap] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Editable capability state
  const [tradeKey, setTradeKey] = useState(currentUser.tradeKey);
  const [district, setDistrict] = useState(currentUser.district);
  const [experienceYears, setExperienceYears] = useState(currentUser.experienceYears);
  const [knowledgeLevel, setKnowledgeLevel] = useState<KnowledgeLevel>(currentUser.knowledgeLevel);
  const [knownSkills, setKnownSkills] = useState<string[]>(currentUser.knownSkills || []);

  const isHindi = lang === 'hi-IN';

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3400);
  };

  const fetchHistory = () => {
    setIsLoading(true);
    apiClient
      .getMyHistory()
      .then((res) => {
        setCandidates(res.candidates);
        setApplications(res.applications);
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    let active = true;
    apiClient
      .getMyHistory()
      .then((res) => {
        if (!active) return;
        setCandidates(res.candidates);
        setApplications(res.applications);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentUser.userId]);

  const trades = catalog?.trades ?? [];
  const districts = catalog?.districts ?? ['Jaipur', 'Jodhpur', 'Kota', 'Bhiwadi', 'Udaipur'];
  const selectedTradeObj = trades.find((t) => t.tradeKey === tradeKey);
  const skillOptions = selectedTradeObj?.requiredSkills ?? [];

  const toggleSkill = (skill: string) => {
    setKnownSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const handleSaveCapabilities = async (e: FormEvent) => {
    e.preventDefault();
    setIsSavingCap(true);
    try {
      const res = await apiClient.updateUserCapabilities({
        tradeKey,
        district,
        experienceYears,
        knowledgeLevel,
        knownSkills
      });
      onCapabilitiesSaved(res.user, res.profile);
      setCandidates((prev) => [res.profile, ...prev]);
      triggerToast('📊 Capabilities saved & Radar Chart rebuilt!');
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Failed to update capabilities');
    } finally {
      setIsSavingCap(false);
    }
  };

  const verifiedCount = candidates.filter((c) => c.verificationLevel === 'Level 1 Verified').length;
  const shortlistedCount = applications.filter(
    (a) => a.status === 'Shortlisted' || a.status === 'Interview Scheduled'
  ).length;

  return (
    <section className="tracker-shell">
      {toastMsg && <div className="toast-banner" role="status">{toastMsg}</div>}

      <div className="hub-header">
        <div>
          <span className="scgj-pill">PERSONAL CAREER TRACKER • {currentUser.name.toUpperCase()}</span>
          <h1>
            {isHindi
              ? `${currentUser.name} का पर्सनल स्किल और जॉब हब`
              : `${currentUser.name}'s Saved Career Tracker`}
          </h1>
          <p>
            {isHindi
              ? 'आपके पुराने स्किल टेस्ट, लाइव एप्लिकेशन स्टेटस और क्षमता अपडेट एक ही जगह पर।'
              : 'Track your saved Skill Passports, live Employer application updates, and calibrate your capabilities.'}
          </p>
        </div>

        <button type="button" className="btn-ghost" onClick={fetchHistory}>
          <RefreshCw size={15} />
          <span>Refresh My Data</span>
        </button>
      </div>

      {/* Personal Summary KPIs */}
      <div className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-icon-box"><Award size={22} /></div>
          <div>
            <span>Saved Skill Assessments</span>
            <h3>{candidates.length}</h3>
          </div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-icon-box"><ShieldCheck size={22} /></div>
          <div>
            <span>Level 1 Verified Passports</span>
            <h3>{verifiedCount}</h3>
          </div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-icon-box"><Briefcase size={22} /></div>
          <div>
            <span>Applications ({shortlistedCount} Shortlisted)</span>
            <h3>{applications.length}</h3>
          </div>
        </div>
      </div>

      <div className="dash-grid">
        {/* Left: Saved Skill Assessments & Live Application Tracker */}
        <div className="right-stack">
          <div className="card">
            <h3 style={{ marginBottom: '12px' }}>
              {isHindi ? 'आपके सेव किए गए स्किल पासपोर्ट' : 'My Saved Skill Assessments & Passports'}
            </h3>
            {isLoading ? (
              <p className="summary-text">Loading saved assessments...</p>
            ) : candidates.length === 0 ? (
              <p className="summary-text">No assessments saved yet. Run Voice Re-Analyze or calibrate capabilities on the right.</p>
            ) : (
              <div className="tracker-list">
                {candidates.map((cand) => (
                  <div key={cand.candidateId} className="tracker-item">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="scgj-pill">{cand.passportId}</span>
                        {cand.verificationLevel === 'Level 1 Verified' ? (
                          <span className="verified-stamp"><ShieldCheck size={11} /> Verified</span>
                        ) : (
                          <span className="unverified-stamp">Self-Reported</span>
                        )}
                      </div>
                      <strong style={{ display: 'block', marginTop: '6px' }}>{cand.matchedRole}</strong>
                      <span className="sub-td">
                        {cand.extracted.tradeLabel} • {cand.extracted.district} • {cand.experienceYears} yrs ({cand.knowledgeLevel || 'intermediate'})
                      </span>
                    </div>
                    <div className="tracker-item-right">
                      <strong>{cand.readinessScore}% Ready</strong>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '6px 11px', fontSize: '0.78rem' }}
                        onClick={() => onOpenProfileOnRadar(cand)}
                      >
                        Open Radar Chart
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginBottom: '12px' }}>
              {isHindi ? 'मेरे जॉब आवेदन (लाइव स्टेटस)' : 'My Job Applications (Live Employer Sync)'}
            </h3>
            {applications.length === 0 ? (
              <p className="summary-text">
                You haven’t applied to any jobs yet. Open your Radar Chart and click 1-Tap Apply on matched jobs!
              </p>
            ) : (
              <div className="tracker-list">
                {applications.map((app) => (
                  <div key={app.id} className="tracker-item">
                    <div>
                      <strong>{app.role}</strong>
                      <span className="sub-td" style={{ display: 'block' }}>
                        {app.company} • {app.salary} • {app.passportId}
                      </span>
                    </div>
                    <div>
                      <span
                        className={
                          app.status === 'Applied' ? 'unverified-stamp' : 'verified-stamp'
                        }
                      >
                        {app.status === 'Applied' ? <Clock size={12} /> : <CheckCircle2 size={12} />}
                        {app.status === 'Shortlisted' ? 'Shortlisted for Interview' : app.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Interactive Capability & Knowledge Calibrator */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', color: 'var(--forest)' }}>
            <SlidersHorizontal size={18} />
            <h3 style={{ color: 'var(--ink)' }}>
              {isHindi ? 'मेरी क्षमता व ज्ञान अपडेट करें' : 'Update My Capability & Knowledge'}
            </h3>
          </div>
          <p className="summary-text" style={{ fontSize: '0.86rem', marginBottom: '14px' }}>
            {isHindi
              ? 'अपना अनुभव या नई सीखी गई स्किल्स चुनें और तुरंत नया रडार चार्ट बनाएं।'
              : 'Update your trade, years of experience, knowledge level, or learned skills to regenerate your Radar Chart.'}
          </p>

          <form onSubmit={handleSaveCapabilities} className="modal-form">
            <div className="form-2col">
              <label>
                Primary Trade
                <select
                  value={tradeKey}
                  onChange={(e) => {
                    setTradeKey(e.target.value);
                    setKnownSkills([]);
                  }}
                >
                  {(trades.length > 0
                    ? trades
                    : [{ tradeKey: currentUser.tradeKey, tradeLabel: currentUser.tradeKey }]
                  ).map((t) => (
                    <option key={t.tradeKey} value={t.tradeKey}>{t.tradeLabel}</option>
                  ))}
                </select>
              </label>
              <label>
                District
                <select value={district} onChange={(e) => setDistrict(e.target.value)}>
                  {districts.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Hands-on Experience ({experienceYears} yrs)
              <input
                type="range"
                min={0}
                max={15}
                value={experienceYears}
                onChange={(e) => setExperienceYears(Number(e.target.value))}
              />
            </label>

            <div className="cap-field">
              <span className="cap-label">Practical Knowledge Level:</span>
              <div className="knowledge-level-pills">
                {(['beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
                  <button
                    type="button"
                    key={lvl}
                    className={knowledgeLevel === lvl ? 'active' : ''}
                    onClick={() => setKnowledgeLevel(lvl)}
                  >
                    {lvl === 'beginner' ? 'Beginner' : lvl === 'intermediate' ? 'Intermediate' : 'Advanced'}
                  </button>
                ))}
              </div>
            </div>

            {skillOptions.length > 0 && (
              <div className="cap-field">
                <span className="cap-label">Skills & Tools You Know:</span>
                <div className="pill-group">
                  {skillOptions.map((skill) => {
                    const active = knownSkills.includes(skill);
                    return (
                      <button
                        type="button"
                        key={skill}
                        className={`skill-select-chip ${active ? 'active' : ''}`}
                        onClick={() => toggleSkill(skill)}
                      >
                        {active ? '✓ ' : '+ '}
                        {skill}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button type="submit" disabled={isSavingCap} className="btn-primary">
              <Sparkles size={15} />
              <span>{isSavingCap ? 'Rebuilding Chart...' : 'Save & Rebuild My Radar Chart'}</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
