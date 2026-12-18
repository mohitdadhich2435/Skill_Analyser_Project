import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Volume2, VolumeX, CheckCircle2, Lock, Unlock, Briefcase, MapPin, Award,
  ArrowRight, RotateCcw, Printer, X, ShieldCheck, RefreshCw, WifiOff, Check, Copy
} from 'lucide-react';
import {
  Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Legend, Tooltip
} from 'recharts';
import { QRCodeSVG } from 'qrcode.react';
import { speakVernacular, stopSpeaking } from '../utils/voice';
import { apiClient } from '../services/apiClient';
import { enqueuePendingApplication } from '../utils/offlineQueue';
import type {
  CandidateApplication,
  GreenJob,
  KnowledgeLevel,
  PendingOfflineApplication,
  SkillProfile,
  SupportedLang,
  TradeQuestion,
  UserAccount
} from '../types/profile';

interface SkillDashboardProps {
  profile: SkillProfile;
  currentUser: UserAccount | null;
  lang: SupportedLang;
  isOnline: boolean;
  pendingApps: PendingOfflineApplication[];
  onPendingChange: (next: PendingOfflineApplication[]) => void;
  onProfileUpdate: (updated: SkillProfile) => void;
  onUserUpdate: (updated: UserAccount) => void;
  onOpenAuth: () => void;
  onReset: () => void;
}

const WORKER_CONTACT_KEY = 'greensetu_worker_contact';

export default function SkillDashboard({
  profile,
  currentUser,
  lang,
  isOnline,
  pendingApps,
  onPendingChange,
  onProfileUpdate,
  onUserUpdate,
  onOpenAuth,
  onReset
}: SkillDashboardProps) {
  const [selectedCertIds, setSelectedCertIds] = useState<string[]>(
    () => profile.selectedCertIds ?? []
  );
  const [submittedApps, setSubmittedApps] = useState<CandidateApplication[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showPassport, setShowPassport] = useState(false);
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [jobFilter, setJobFilter] = useState<'all' | 'ready'>('all');
  const [toastMsg, setToastMsg] = useState('');

  // Progressive Onboarding Apply Modal state (pre-filled when signed in)
  const [applyTargetJob, setApplyTargetJob] = useState<GreenJob | null>(null);
  const [workerName, setWorkerName] = useState<string>(() => {
    if (currentUser?.name) return currentUser.name;
    try {
      const saved = JSON.parse(window.localStorage.getItem(WORKER_CONTACT_KEY) || '{}');
      return saved.name || '';
    } catch {
      return '';
    }
  });
  const [workerPhone, setWorkerPhone] = useState<string>(() => {
    if (currentUser?.phoneOrEmail) return currentUser.phoneOrEmail;
    try {
      const saved = JSON.parse(window.localStorage.getItem(WORKER_CONTACT_KEY) || '{}');
      return saved.phone || '';
    } catch {
      return '';
    }
  });
  const [isApplying, setIsApplying] = useState(false);

  // 3-Question Spoken Trade Check Modal state
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [verifyQuestions, setVerifyQuestions] = useState<TradeQuestion[]>([]);
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [verifyResult, setVerifyResult] = useState<{
    passed: boolean;
    correctCount: number;
    totalQuestions: number;
  } | null>(null);

  const isHindi = lang === 'hi-IN';
  const isHinglish = lang === 'hinglish';

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3600);
  };

  const refreshApplicationStatuses = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const apps = await apiClient.getCandidateApplications(profile.candidateId);
      setSubmittedApps(apps);
    } catch {
      // Ignore silent refresh error when offline
    }
  }, [profile.candidateId]);

  useEffect(() => {
    if (!navigator.onLine) return;
    let active = true;
    apiClient
      .getCandidateApplications(profile.candidateId)
      .then((apps) => {
        if (active) setSubmittedApps(apps);
      })
      .catch(() => {
        // Ignore silent refresh error when offline
      });
    return () => {
      active = false;
    };
  }, [profile.candidateId, pendingApps.length]);

  const handleCalibrateKnowledge = async (nextLevel: KnowledgeLevel) => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    setIsCalibrating(true);
    try {
      const res = await apiClient.updateUserCapabilities({
        tradeKey: profile.tradeKey,
        knowledgeLevel: nextLevel,
        experienceYears: profile.experienceYears
      });
      onUserUpdate(res.user);
      onProfileUpdate(res.profile);
      setSelectedCertIds([]);
      triggerToast(`📊 Radar Chart rebuilt for ${nextLevel} capability level!`);
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Could not update capability');
    } finally {
      setIsCalibrating(false);
    }
  };

  const toggleCert = (id: string) => {
    const next = selectedCertIds.includes(id)
      ? selectedCertIds.filter((item) => item !== id)
      : [...selectedCertIds, id];
    setSelectedCertIds(next);
    onProfileUpdate({ ...profile, selectedCertIds: next });

    if (navigator.onLine && isOnline) {
      apiClient.updateCandidateCerts(profile.candidateId, next).catch(() => {});
    }
  };

  const handleResetCerts = () => {
    setSelectedCertIds([]);
    onProfileUpdate({ ...profile, selectedCertIds: [] });
    if (navigator.onLine && isOnline) {
      apiClient.updateCandidateCerts(profile.candidateId, []).catch(() => {});
    }
    triggerToast('Reset simulated micro-certifications to baseline.');
  };

  const handleCopySummary = async () => {
    const text = [
      `GreenSetu Skill Passport: ${profile.passportId}`,
      `Role: ${profile.matchedRole} (${profile.scgjCode})`,
      `District: ${profile.extracted.district} | Exp: ${profile.experienceYears} yrs`,
      `Readiness: ${currentReadiness}% (${profile.verificationLevel})`,
      `Est. Pay: Rs ${profile.currentSalary.toLocaleString('en-IN')} -> Rs ${finalProjectedSalary.toLocaleString('en-IN')}/mo`,
      `Verified Skills: ${profile.verifiedSkills.join(', ')}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      triggerToast('📋 Passport summary copied! Paste directly in WhatsApp.');
    } catch {
      triggerToast('Could not copy automatically. Use Print / Save PDF.');
    }
  };

  const activeCerts = profile.microCerts.filter((c) => selectedCertIds.includes(c.id));
  const boostPercent = activeCerts.reduce((sum, c) => sum + c.readinessBoost, 0);
  const salaryBoost = activeCerts.reduce((sum, c) => sum + c.salaryBoost, 0);

  const currentReadiness = Math.min(98, profile.readinessScore + boostPercent);
  const finalProjectedSalary = profile.projectedSalary + salaryBoost;
  const unlockedSkills = new Set(activeCerts.flatMap((c) => c.unlocksSkills));

  const dynamicRadarData = profile.radarData.map((point) => {
    const isBoosted = point.boostOnCertId && selectedCertIds.includes(point.boostOnCertId);
    return {
      ...point,
      current: isBoosted ? Math.min(95, point.required + 4) : point.current
    };
  });

  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (currentReadiness / 100) * circumference;

  const summaryText = isHindi
    ? profile.summaryHi
    : isHinglish
      ? profile.summaryHinglish
      : profile.summaryEn;

  const handleToggleSpeech = () => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    speakVernacular(summaryText, lang, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false)
    });
  };

  const handleOpenVerifyModal = async () => {
    setVerifyResult(null);
    setCurrentQIdx(0);
    setSelectedAnswers({});
    setShowVerifyModal(true);
    try {
      const qs = await apiClient.getTradeQuestions(profile.tradeKey);
      setVerifyQuestions(qs);
    } catch {
      triggerToast('Could not load trade check questions. Ensure backend is reachable.');
      setShowVerifyModal(false);
    }
  };

  const handlePickVerifyAnswer = async (questionId: string, optionId: string) => {
    const nextAnswers = { ...selectedAnswers, [questionId]: optionId };
    setSelectedAnswers(nextAnswers);

    if (currentQIdx + 1 < verifyQuestions.length) {
      setCurrentQIdx((prev) => prev + 1);
      return;
    }

    try {
      const res = await apiClient.submitTradeVerification(profile.candidateId, nextAnswers);
      setVerifyResult({
        passed: res.passed,
        correctCount: res.correctCount,
        totalQuestions: res.totalQuestions
      });
      if (res.passed) {
        onProfileUpdate({
          ...profile,
          verificationLevel: res.verificationLevel,
          verificationBonus: res.verificationBonus,
          readinessScore: res.readinessScore
        });
        triggerToast('🛡️ Level 1 Verified! Readiness score boosted by +10%');
      }
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Verification failed');
    }
  };

  const handleSubmitApplication = async (e: FormEvent) => {
    e.preventDefault();
    if (!applyTargetJob || !workerName.trim() || !workerPhone.trim()) return;
    setIsApplying(true);

    window.localStorage.setItem(
      WORKER_CONTACT_KEY,
      JSON.stringify({ name: workerName.trim(), phone: workerPhone.trim() })
    );

    const payload = {
      candidateId: profile.candidateId,
      passportId: profile.passportId,
      candidateName: workerName.trim(),
      phone: workerPhone.trim(),
      jobId: applyTargetJob.id,
      company: applyTargetJob.company,
      role: applyTargetJob.title,
      salary: applyTargetJob.salary,
      readiness: currentReadiness,
      verified: profile.verificationLevel === 'Level 1 Verified',
      verificationLevel: profile.verificationLevel
    };

    const enqueueLocally = () => {
      const nextPending = enqueuePendingApplication(payload);
      onPendingChange(nextPending);
      setApplyTargetJob(null);
      triggerToast('📶 Offline: Application queued locally and will auto-sync on 2G/4G!');
    };

    if (!navigator.onLine || !isOnline) {
      enqueueLocally();
      setIsApplying(false);
      return;
    }

    try {
      const created = await apiClient.submitApplication(payload);
      setSubmittedApps((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
      setApplyTargetJob(null);
      triggerToast(`✅ Applied to ${applyTargetJob.company} with Passport ${profile.passportId}`);
    } catch {
      enqueueLocally();
    } finally {
      setIsApplying(false);
    }
  };

  const activeQuestion = verifyQuestions[currentQIdx];

  return (
    <div className="dashboard-container">
      {toastMsg && <div className="toast-banner" role="status">{toastMsg}</div>}

      {/* Top Action Bar */}
      <div className="dash-topbar">
        <button onClick={onReset} className="btn-ghost">
          <RotateCcw size={16} />
          <span>{isHindi ? 'नया प्रोफ़ाइल जांचें' : 'Analyze Another Trade'}</span>
        </button>

        <div className="dash-actions">
          <button onClick={refreshApplicationStatuses} className="btn-ghost" title="Sync latest Employer status">
            <RefreshCw size={15} />
            <span>{isHindi ? 'स्टेटस रिफ्रेश' : 'Sync Status'}</span>
          </button>

          <button
            onClick={handleToggleSpeech}
            className={`btn-audio ${isSpeaking ? 'speaking' : ''}`}
          >
            {isSpeaking ? <VolumeX size={17} /> : <Volume2 size={17} />}
            <span>
              {isSpeaking
                ? isHindi ? 'आवाज़ रोकें' : 'Stop Audio'
                : isHindi ? 'हिंदी में सुनें' : 'Listen Summary'}
            </span>
          </button>

          <button
            onClick={handleCopySummary}
            className="btn-ghost"
            title="Copy WhatsApp-ready Passport summary"
          >
            <Copy size={15} />
            <span>{isHindi ? 'कॉपी करें' : 'Copy Summary'}</span>
          </button>

          <button onClick={() => setShowPassport(true)} className="btn-primary">
            <Award size={17} />
            <span>{isHindi ? 'QR स्किल पासपोर्ट' : 'QR Skill Passport'}</span>
          </button>
        </div>
      </div>

      {/* Extracted NLP Entities Ribbon */}
      <div className="nlp-ribbon">
        <div className="nlp-ribbon-title">
          <span>{isHindi ? 'AI द्वारा निकाले गए तथ्य:' : 'NLP Extracted Entities:'}</span>
        </div>
        <div className="nlp-tags">
          <span className="nlp-tag"><strong>Passport:</strong> {profile.passportId}</span>
          <span className="nlp-tag"><strong>Trade:</strong> {profile.extracted.tradeLabel}</span>
          <span className="nlp-tag"><strong>District:</strong> {profile.extracted.district}</span>
          <span className="nlp-tag"><strong>Exp:</strong> {profile.experienceYears} yr(s)</span>
          <span className="nlp-tag"><strong>Parser:</strong> {profile.extracted.extractorSource}</span>
        </div>
      </div>

      <div className="dash-grid">
        {/* Left Column: Readiness + Verification CTA + Radar + Skills */}
        <div className="card">
          <div className="role-header">
            <div className="role-badges-row">
              <span className="scgj-pill">SCGJ Pack: {profile.scgjCode}</span>
              {profile.verificationLevel === 'Level 1 Verified' ? (
                <span className="verified-stamp">
                  <ShieldCheck size={13} /> Level 1 Verified (+10%)
                </span>
              ) : (
                <span className="unverified-stamp">Self-Reported Skills</span>
              )}
            </div>
            <h2>{profile.matchedRole}</h2>
            <p className="summary-text">{summaryText}</p>
            <div className="mentor-note-box">
              <span className="mentor-avatar">GS</span>
              <p>
                {isHindi
                  ? 'मेंटर नोट: आपके हाथों का काम ही आपकी सबसे बड़ी डिग्री है। बस नीचे एक छोटा ब्रिज मॉड्यूल टिक करके अपना बदलाव देखें।'
                  : 'Mentor Note: Your real-world floor skill is your strongest asset. Toggle a free bridge module on the right to preview your pay jump.'}
              </p>
            </div>
          </div>

          {profile.verificationLevel !== 'Level 1 Verified' && (
            <div className="verify-cta-strip">
              <div>
                <strong>{isHindi ? '30-सेकंड बोलकर स्किल वेरिफिकेशन' : 'Upgrade Passport: 3-Question Trade Check'}</strong>
                <span>
                  {isHindi
                    ? '3 आसान सवालों के जवाब देकर +10% स्कोर और वेरिफाइड बैज पाएं।'
                    : 'Pass 2/3 trade questions with audio readout to earn +10% readiness & Level 1 Verified badge.'}
                </span>
              </div>
              <button type="button" className="btn-primary" onClick={handleOpenVerifyModal}>
                <ShieldCheck size={16} />
                <span>{isHindi ? 'वेरिफाई करें (30 सेकंड)' : 'Verify My Skills (30 sec Audio Check)'}</span>
              </button>
            </div>
          )}

          <div className="gauge-row">
            <div className="gauge-wrapper">
              <svg width="108" height="108" className="gauge-svg" viewBox="0 0 130 130">
                <circle cx="65" cy="65" r={radius} className="gauge-bg" />
                <circle
                  cx="65"
                  cy="65"
                  r={radius}
                  className="gauge-progress"
                  style={{ strokeDasharray: circumference, strokeDashoffset }}
                />
              </svg>
              <div className="gauge-center">
                <span className="gauge-value">{currentReadiness}%</span>
                <span className="gauge-label">{isHindi ? 'तैयारी' : 'Readiness'}</span>
              </div>
            </div>

            <div className="salary-jump-box">
              <div className="salary-head">
                <span className="salary-tag">
                  {isHindi ? 'मासिक वेतन में संभावित उछाल' : 'Projected Monthly Salary Jump'}
                </span>
                <span className="formula-pill" title="Deterministic NSQF Weighted Formula">
                  {profile.scoreBreakdown.matchedWeight}/{profile.scoreBreakdown.totalWeight} wt
                </span>
              </div>

              <div className="salary-compare">
                <div>
                  <small>{profile.currentTrack}</small>
                  <p className="old-sal">₹{profile.currentSalary.toLocaleString('en-IN')}</p>
                </div>
                <ArrowRight color="#065f46" />
                <div>
                  <small>{isHindi ? 'ग्रीन-टेक रोल' : 'Green-Tech Role'}</small>
                  <p className="new-sal">₹{finalProjectedSalary.toLocaleString('en-IN')}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="radar-box">
            <div className="radar-header radar-header-flex">
              <h4>
                {isHindi
                  ? 'लाइव स्किल-गैप रडार (आपकी क्षमता व ज्ञान के आधार पर)'
                  : 'Capability & Knowledge Skill-Gap Radar'}
              </h4>
              <div className="calibrator-pills" title="Adjust your capability level to rebuild chart">
                {(['beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
                  <button
                    type="button"
                    key={lvl}
                    disabled={isCalibrating}
                    className={(profile.knowledgeLevel ?? 'intermediate') === lvl ? 'active' : ''}
                    onClick={() => handleCalibrateKnowledge(lvl)}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ width: '100%', height: 215 }}>
              <ResponsiveContainer>
                <RadarChart data={dynamicRadarData} outerRadius="72%">
                  <PolarGrid stroke="#cbd5e1" />
                  <PolarAngleAxis dataKey="skill" tick={{ fill: '#2b4438', fontSize: 11, fontWeight: 600 }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                  <Tooltip />
                  <Radar
                    name="Green Job Target"
                    dataKey="required"
                    stroke="#b45309"
                    fill="#f59e0b"
                    fillOpacity={0.18}
                  />
                  <Radar
                    name="Your Skill Level"
                    dataKey="current"
                    stroke="#046c4e"
                    fill="#10b981"
                    fillOpacity={0.38}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="skills-section">
            <h4>{isHindi ? 'आपकी मौजूदा वेरिफाइड स्किल्स' : 'Verified Skills You Have'}</h4>
            <div className="pill-group">
              {profile.verifiedSkills.map((skill) => (
                <span key={skill} className="skill-pill verified">
                  <CheckCircle2 size={14} /> {skill}
                </span>
              ))}
            </div>

            <h4 style={{ marginTop: '16px' }}>
              {isHindi ? 'ब्रिज करने योग्य स्किल गैप' : 'Skill Gaps to Unlock'}
            </h4>
            <div className="pill-group">
              {profile.missingSkills.map((skill) => {
                const isUnlocked = unlockedSkills.has(skill);
                return (
                  <span key={skill} className={`skill-pill ${isUnlocked ? 'unlocked' : 'missing'}`}>
                    {isUnlocked ? <Unlock size={14} /> : <Lock size={14} />}
                    {skill}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Micro-Cert Simulator + Matched Jobs */}
        <div className="right-stack">
          <div className="card">
            <div className="sim-header">
              <div className="sim-header-row">
                <span className="rpl-badge">PMKVY 4.0 RPL Eligible • Free Bridge Track</span>
                {selectedCertIds.length > 0 && (
                  <button type="button" className="btn-small" onClick={handleResetCerts}>
                    <RotateCcw size={12} />
                    <span>Reset ({selectedCertIds.length})</span>
                  </button>
                )}
              </div>
              <h3 style={{ marginTop: '6px' }}>
                {isHindi ? 'स्किल-ब्रिज सिम्युलेटर' : 'Interactive Micro-Cert Simulator'}
              </h3>
              <p>
                {isHindi
                  ? 'नीचे कोर्स पर टिक करें और रडार चार्ट + सैलरी को लाइव बढ़ते देखें:'
                  : 'Check a short bridge course below to watch your Radar Chart, Readiness & Pay jump live:'}
              </p>
            </div>

            <div className="cert-list">
              {profile.microCerts.map((cert) => {
                const checked = selectedCertIds.includes(cert.id);
                return (
                  <label key={cert.id} className={`cert-item ${checked ? 'active' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCert(cert.id)}
                    />
                    <div className="cert-info">
                      <div className="cert-top">
                        <strong>{cert.title}</strong>
                        <span className="boost-tag">
                          +{cert.readinessBoost}% • +₹{cert.salaryBoost.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <span className="cert-meta">
                        {cert.provider} • {cert.duration} • <strong>{cert.cost}</strong>
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="jobs-section">
              <div className="jobs-toolbar">
                <h3>
                  <Briefcase size={17} />
                  <span>{isHindi ? 'आपके पास वेरिफाइड ग्रीन नौकरियाँ' : 'Matched Green Jobs Nearby'}</span>
                </h3>
                <div className="calibrator-pills" role="group" aria-label="Filter jobs">
                  <button
                    type="button"
                    className={jobFilter === 'all' ? 'active' : ''}
                    onClick={() => setJobFilter('all')}
                  >
                    All ({profile.matchedJobs.length})
                  </button>
                  <button
                    type="button"
                    className={jobFilter === 'ready' ? 'active' : ''}
                    onClick={() => setJobFilter('ready')}
                  >
                    Ready Now ({profile.matchedJobs.filter((j) => currentReadiness >= j.minReadiness).length})
                  </button>
                </div>
              </div>

              <div className="jobs-list">
                {profile.matchedJobs
                  .filter((job) => (jobFilter === 'ready' ? currentReadiness >= job.minReadiness : true))
                  .map((job) => {
                  const syncedApp = submittedApps.find((a) => a.jobId === job.id);
                  const isQueuedOffline = pendingApps.some(
                    (p) => p.candidateId === profile.candidateId && p.jobId === job.id
                  );

                  return (
                    <div key={job.id} className="job-card">
                      <div>
                        <span className="scgj-pill">Min {job.minReadiness}% Ready</span>
                        <h4>{job.title}</h4>
                        <p className="job-company">{job.company}</p>
                        <span className="job-loc">
                          <MapPin size={13} /> {job.location}
                        </span>
                      </div>

                      <div className="job-right">
                        <span className="job-salary">{job.salary}</span>
                        <div className="job-btns">
                          <button
                            type="button"
                            className="btn-small"
                            onClick={() =>
                              speakVernacular(
                                `${job.title} at ${job.company}, ${job.location}. Salary ${job.salary}`,
                                'en-IN'
                              )
                            }
                            title="Read Aloud"
                          >
                            <Volume2 size={14} />
                          </button>

                          {syncedApp ? (
                            <span
                              className={`btn-apply ${
                                syncedApp.status === 'Applied' ? 'applied' : 'shortlisted'
                              }`}
                            >
                              <Check size={14} />
                              {syncedApp.status === 'Shortlisted'
                                ? 'Shortlisted for Interview'
                                : syncedApp.status}
                            </span>
                          ) : isQueuedOffline ? (
                            <span className="btn-apply queued">
                              <WifiOff size={13} /> Queued (Offline)
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn-apply"
                              onClick={() => setApplyTargetJob(job)}
                            >
                              {isHindi ? 'आवेदन करें' : '1-Tap Apply'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="card">
            <h3 style={{ fontSize: '0.98rem', marginBottom: '8px' }}>
              {isHindi ? 'नज़दीकी ट्रेनिंग सेंटर' : 'Assigned Practical Training Hub'}
            </h3>
            <p className="summary-text">
              <strong>{profile.trainingCenter}</strong>
            </p>
            <p className="summary-text" style={{ marginTop: '6px', fontSize: '0.84rem' }}>
              {isHindi
                ? 'डॉक्यूमेंट्स: केवल आधार कार्ड, बैंक पासबुक और पुरानी ITI/अनुभव स्व-घोषणा।'
                : 'Documents needed: Aadhaar Card, bank passbook for DBT, and prior work declaration.'}
            </p>
          </div>
        </div>
      </div>

      {/* Progressive Onboarding Apply Modal */}
      {applyTargetJob && (
        <div className="modal-overlay" onClick={() => setApplyTargetJob(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <button className="close-btn" onClick={() => setApplyTargetJob(null)} aria-label="Close">
              <X size={18} />
            </button>
            <span className="scgj-pill">1-TAP GREEN JOB APPLICATION</span>
            <h3 style={{ marginTop: '10px', fontSize: '1.15rem' }}>{applyTargetJob.title}</h3>
            <p className="summary-text" style={{ fontSize: '0.85rem' }}>
              {applyTargetJob.company} • {applyTargetJob.salary}
            </p>

            <form onSubmit={handleSubmitApplication} className="modal-form">
              <label>
                {isHindi ? 'आपका पूरा नाम' : 'Your Full Name'}
                <input
                  type="text"
                  required
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value)}
                  placeholder="e.g., Ramesh Kumar"
                />
              </label>
              <label>
                {isHindi ? 'मोबाइल नंबर (इंटरव्यू कॉल के लिए)' : 'Mobile Phone Number'}
                <input
                  type="tel"
                  required
                  value={workerPhone}
                  onChange={(e) => setWorkerPhone(e.target.value)}
                  placeholder="e.g., 98290 11204"
                />
              </label>
              <button type="submit" disabled={isApplying} className="btn-primary">
                {isApplying
                  ? 'Sending...'
                  : isOnline
                    ? isHindi ? 'QR पासपोर्ट भेजें' : 'Submit Application with QR Passport'
                    : isHindi ? 'ऑफ़लाइन सेव करें (ऑटो-सिंक)' : 'Save Offline & Auto-Sync Later'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 3-Question Spoken Trade Check Modal */}
      {showVerifyModal && (
        <div className="modal-overlay" onClick={() => setShowVerifyModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <button className="close-btn" onClick={() => setShowVerifyModal(false)} aria-label="Close">
              <X size={18} />
            </button>

            <span className="scgj-pill">30-SEC TRADE VERIFICATION • {profile.extracted.tradeLabel.toUpperCase()}</span>

            {verifyResult ? (
              <div style={{ marginTop: '16px', textAlign: 'center' }}>
                <div style={{ marginBottom: '12px' }}>
                  {verifyResult.passed ? (
                    <span className="verified-stamp" style={{ fontSize: '0.9rem', padding: '8px 16px' }}>
                      <ShieldCheck size={18} /> Level 1 Verified! ({verifyResult.correctCount}/{verifyResult.totalQuestions} Correct)
                    </span>
                  ) : (
                    <span className="unverified-stamp" style={{ fontSize: '0.9rem', padding: '8px 16px' }}>
                      Score: {verifyResult.correctCount}/{verifyResult.totalQuestions} — Need 2/3 to pass
                    </span>
                  )}
                </div>
                <p className="summary-text" style={{ marginBottom: '16px' }}>
                  {verifyResult.passed
                    ? 'Your QR Skill Passport is now upgraded to Level 1 Verified and your readiness score increased by +10%!'
                    : 'Review the safety basics and try the 3-question check again.'}
                </p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setShowVerifyModal(false)}
                >
                  Back to Dashboard
                </button>
              </div>
            ) : activeQuestion ? (
              <div style={{ marginTop: '14px' }}>
                <div className="verify-progress-dots">
                  {verifyQuestions.map((q, idx) => (
                    <div
                      key={q.id}
                      className={`verify-dot ${
                        idx < currentQIdx ? 'done' : idx === currentQIdx ? 'active' : ''
                      }`}
                    />
                  ))}
                </div>

                <div className="verify-question-head">
                  <h3>
                    Q{currentQIdx + 1}. {isHindi ? activeQuestion.questionHi : activeQuestion.questionEn}
                  </h3>
                  <button
                    type="button"
                    className="btn-audio"
                    onClick={() =>
                      speakVernacular(
                        isHindi ? activeQuestion.questionHi : activeQuestion.questionEn,
                        isHindi ? 'hi-IN' : 'en-IN'
                      )
                    }
                    title="Read Question Aloud"
                  >
                    <Volume2 size={16} />
                  </button>
                </div>

                <div className="verify-options">
                  {activeQuestion.options.map((opt) => (
                    <button
                      type="button"
                      key={opt.id}
                      className="verify-option-btn"
                      onClick={() => handlePickVerifyAnswer(activeQuestion.id, opt.id)}
                    >
                      {isHindi ? opt.labelHi : opt.labelEn}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="summary-text" style={{ marginTop: '16px' }}>Loading trade questions...</p>
            )}
          </div>
        </div>
      )}

      {/* Printable QR Green Skill Passport Modal */}
      {showPassport && (
        <div className="modal-overlay" onClick={() => setShowPassport(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <button className="close-btn" onClick={() => setShowPassport(false)} aria-label="Close Passport">
              <X size={18} />
            </button>

            <div className="passport-banner">
              <span>GREEN SKILL PASSPORT • {profile.passportId}</span>
              <span>{profile.verificationLevel.toUpperCase()}</span>
            </div>

            <div className="passport-header">
              <div>
                <h2 style={{ fontSize: '1.25rem' }}>{workerName || profile.extracted.tradeLabel}</h2>
                <p className="summary-text" style={{ fontSize: '0.84rem' }}>
                  {profile.location} • {profile.experienceYears} yrs Exp
                </p>
                <div style={{ marginTop: '8px' }}>
                  {profile.verificationLevel === 'Level 1 Verified' ? (
                    <span className="verified-stamp">
                      <ShieldCheck size={12} /> Level 1 Verified • {currentReadiness}% Ready
                    </span>
                  ) : (
                    <span className="unverified-stamp">Self-Reported • {currentReadiness}% Ready</span>
                  )}
                </div>
              </div>
              <div className="qr-box">
                <QRCodeSVG
                  value={`GreenSetu|${profile.passportId}|${profile.scgjCode}|${profile.verificationLevel}|Readiness:${currentReadiness}%`}
                  size={84}
                />
                <small>Scan to Verify</small>
              </div>
            </div>

            <div className="passport-body">
              <p><strong>Target Green Role:</strong> {profile.matchedRole}</p>
              <p><strong>SCGJ Qualification Pack:</strong> {profile.scgjCode}</p>
              <p><strong>Training Hub:</strong> {profile.trainingCenter}</p>
              <p>
                <strong>Verified & Simulated Skills:</strong>{' '}
                {[...profile.verifiedSkills, ...unlockedSkills].join(', ')}
              </p>
            </div>

            <div className="passport-footer">
              <span className="summary-text" style={{ fontSize: '0.74rem' }}>
                Valid at NSDC / SCGJ Partner Hubs
              </span>
              <button type="button" className="btn-primary" onClick={() => window.print()}>
                <Printer size={15} /> Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
