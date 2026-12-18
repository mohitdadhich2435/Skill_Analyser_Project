import { useEffect, useState, type FormEvent } from 'react';
import { LogIn, Sparkles, UserPlus, X } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type {
  BackendCatalog,
  KnowledgeLevel,
  SkillProfile,
  SupportedLang,
  UserAccount
} from '../types/profile';

interface AuthModalProps {
  initialMode: 'login' | 'register';
  lang: SupportedLang;
  catalog: BackendCatalog | null;
  onClose: () => void;
  onAuthSuccess: (user: UserAccount, profile: SkillProfile) => void;
}

const DEFAULT_TRADES = [
  { tradeKey: 'electrician', tradeLabel: 'Electrician / Wireman', requiredSkills: ['AC House Wiring', 'Multimeter Diagnostics', 'Circuit Safety & PPE', 'DC-to-AC String Inverters'] },
  { tradeKey: 'bike_mechanic', tradeLabel: '2-Wheeler / Scooter Mechanic', requiredSkills: ['Mechanical Assembly & Tools', 'Brake, Suspension & Hub Drive', 'Vehicle Fault Inspection', 'Li-Ion Battery BMS & HV Safety'] },
  { tradeKey: 'ac_technician', tradeLabel: 'AC & Refrigeration Technician', requiredSkills: ['Copper Brazing & Pressure Test', 'Vacuuming & Refrigerant Charging', 'Flammable Refrigerant Safety', 'R290 Eco Heat-Pump Commissioning'] },
  { tradeKey: 'welder', tradeLabel: 'Arc / MIG Welder', requiredSkills: ['Arc / MIG Structural Welding', 'Module Rack Cutting & Grinding', 'Work-at-Height Harness Safety'] },
  { tradeKey: 'plumber', tradeLabel: 'Plumber & Pipe Fitter', requiredSkills: ['UPVC / CPVC & GI Pipe Fitting', 'Hydro Pressure & Leak Testing', 'Hot-Water & Roof Safety'] },
  { tradeKey: 'agri_pump', tradeLabel: 'Agri-Pump & Submersible Motor Tech', requiredSkills: ['Submersible Motor & Borewell Pull', 'Starter & Relay Wiring', 'Copper Earthing & Lightning Safety'] }
];

export default function AuthModal({
  initialMode,
  lang,
  catalog,
  onClose,
  onAuthSuccess
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [demoUsers, setDemoUsers] = useState<UserAccount[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Login form
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Sign up + Capability & Knowledge form
  const [name, setName] = useState('');
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tradeKey, setTradeKey] = useState('electrician');
  const [district, setDistrict] = useState('Jaipur');
  const [experienceYears, setExperienceYears] = useState(2);
  const [knowledgeLevel, setKnowledgeLevel] = useState<KnowledgeLevel>('intermediate');
  const [knownSkills, setKnownSkills] = useState<string[]>([]);

  const isHindi = lang === 'hi-IN';
  const trades = catalog?.trades?.length ? catalog.trades : DEFAULT_TRADES;
  const districts = catalog?.districts ?? ['Jaipur', 'Jodhpur', 'Kota', 'Bhiwadi', 'Udaipur'];
  const selectedTradeObj = trades.find((t) => t.tradeKey === tradeKey) ?? trades[0];
  const tradeSkillOptions = selectedTradeObj?.requiredSkills ?? [];

  useEffect(() => {
    apiClient
      .getDemoUsers()
      .then(setDemoUsers)
      .catch(() => {});
  }, []);

  const toggleSkill = (skill: string) => {
    setKnownSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      const res = await apiClient.loginUser({
        phoneOrEmail: loginId.trim(),
        password: loginPassword
      });
      onAuthSuccess(res.user, res.profile);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDemoLogin = async (demoUserId: string) => {
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      const res = await apiClient.loginUser({ demoUserId });
      onAuthSuccess(res.user, res.profile);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      const res = await apiClient.registerUser({
        name: name.trim(),
        phoneOrEmail: phoneOrEmail.trim(),
        password,
        tradeKey,
        district,
        experienceYears,
        knowledgeLevel,
        knownSkills
      });
      onAuthSuccess(res.user, res.profile);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card auth-modal-card" onClick={(e) => e.stopPropagation()}>
        <button className="close-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setMode('login');
              setErrorMsg('');
            }}
          >
            <LogIn size={15} />
            <span>{isHindi ? 'लॉगिन (Login)' : 'Login / Sign In'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => {
              setMode('register');
              setErrorMsg('');
            }}
          >
            <UserPlus size={15} />
            <span>{isHindi ? 'नया अकाउंट बनाएं (Sign Up)' : 'Sign Up & Build Chart'}</span>
          </button>
        </div>

        {errorMsg && <p className="error-text" style={{ marginBottom: '10px' }}>{errorMsg}</p>}

        {mode === 'login' ? (
          <div>
            <p className="summary-text" style={{ fontSize: '0.86rem', marginBottom: '12px' }}>
              {isHindi
                ? 'लॉगिन करते ही आपकी क्षमता और ज्ञान के अनुसार आपका स्किल रडार चार्ट बन जाएगा।'
                : 'Sign in to load your personalized Skill Radar Chart built from your capability & knowledge.'}
            </p>

            <form onSubmit={handleLogin} className="modal-form">
              <label>
                {isHindi ? 'मोबाइल नंबर या ईमेल' : 'Phone Number or Email'}
                <input
                  type="text"
                  required
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="9829011204"
                />
              </label>
              <label>
                {isHindi ? 'पासवर्ड' : 'Password'}
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••"
                />
              </label>
              <button type="submit" disabled={isSubmitting} className="btn-primary">
                <LogIn size={15} />
                <span>{isSubmitting ? 'Signing in...' : isHindi ? 'लॉगिन करें' : 'Login & Load My Chart'}</span>
              </button>
            </form>

            {demoUsers.length > 0 && (
              <div className="demo-login-box">
                <span>{isHindi ? '1-टैप डेमो लॉगिन (तुलना करके देखें):' : '1-Tap Demo Logins (Compare Different Capability Charts):'}</span>
                <div className="demo-login-list">
                  {demoUsers.map((u) => (
                    <button
                      type="button"
                      key={u.userId}
                      disabled={isSubmitting}
                      className="demo-user-btn"
                      onClick={() => handleDemoLogin(u.userId)}
                    >
                      <strong>{u.name}</strong>
                      <span>
                        {u.tradeKey} • {u.experienceYears} yr • {u.knowledgeLevel}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleRegister} className="modal-form">
            <div className="form-2col">
              <label>
                {isHindi ? 'पूरा नाम' : 'Full Name'}
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Suresh Kumar"
                />
              </label>
              <label>
                {isHindi ? 'फ़ोन या ईमेल' : 'Phone or Email'}
                <input
                  type="text"
                  required
                  value={phoneOrEmail}
                  onChange={(e) => setPhoneOrEmail(e.target.value)}
                  placeholder="98290..."
                />
              </label>
            </div>

            <div className="form-2col">
              <label>
                {isHindi ? 'पासवर्ड' : 'Password (min 4 chars)'}
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password"
                />
              </label>
              <label>
                {isHindi ? 'जिला' : 'District'}
                <select value={district} onChange={(e) => setDistrict(e.target.value)}>
                  {districts.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-2col">
              <label>
                {isHindi ? 'आपका मुख्य ट्रेड' : 'Your Trade'}
                <select
                  value={tradeKey}
                  onChange={(e) => {
                    setTradeKey(e.target.value);
                    setKnownSkills([]);
                  }}
                >
                  {trades.map((t) => (
                    <option key={t.tradeKey} value={t.tradeKey}>{t.tradeLabel}</option>
                  ))}
                </select>
              </label>
              <label>
                {isHindi ? `अनुभव (${experienceYears} साल)` : `Experience (${experienceYears} yrs)`}
                <input
                  type="range"
                  min={0}
                  max={15}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(Number(e.target.value))}
                />
              </label>
            </div>

            <div className="cap-field">
              <span className="cap-label">
                {isHindi ? 'आपकी वर्तमान कार्य क्षमता / ज्ञान स्तर:' : 'Your Capability & Knowledge Level:'}
              </span>
              <div className="knowledge-level-pills">
                {(['beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
                  <button
                    type="button"
                    key={lvl}
                    className={knowledgeLevel === lvl ? 'active' : ''}
                    onClick={() => setKnowledgeLevel(lvl)}
                  >
                    {lvl === 'beginner'
                      ? 'Beginner (Helper)'
                      : lvl === 'intermediate'
                        ? 'Intermediate (Solo)'
                        : 'Advanced (Lead)'}
                  </button>
                ))}
              </div>
            </div>

            {tradeSkillOptions.length > 0 && (
              <div className="cap-field">
                <span className="cap-label">
                  {isHindi ? 'जो स्किल्स आपको पहले से आती हैं उन्हें चुनें:' : 'Tap Skills / Tools You Already Know:'}
                </span>
                <div className="pill-group">
                  {tradeSkillOptions.map((skill) => {
                    const selected = knownSkills.includes(skill);
                    return (
                      <button
                        type="button"
                        key={skill}
                        className={`skill-select-chip ${selected ? 'active' : ''}`}
                        onClick={() => toggleSkill(skill)}
                      >
                        {selected ? '✓ ' : '+ '}
                        {skill}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button type="submit" disabled={isSubmitting} className="btn-primary">
              <Sparkles size={15} />
              <span>{isSubmitting ? 'Creating Account & Chart...' : 'Sign Up & Generate My Chart'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
