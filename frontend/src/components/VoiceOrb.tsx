import { useState, useRef, type FormEvent } from 'react';
import {
  Mic, MicOff, Send, Cpu, Zap, Bike, Wind, Flame, Droplets, Sprout,
  ShieldCheck, TrendingUp, MapPin, CheckCircle2, QrCode, Volume2
} from 'lucide-react';
import { startVoiceRecognition, type SpeechRecognitionInstance } from '../utils/voice';
import type { BackendCatalog, RajasthanOpportunities, SupportedLang } from '../types/profile';

interface VoiceOrbProps {
  lang: SupportedLang;
  opportunities: RajasthanOpportunities | null;
  catalog: BackendCatalog | null;
  onAnalyze: (text: string, district: string, experienceYears: number) => void;
  isLoading: boolean;
  pipelineStep: number;
}

const PIPELINE_LABELS = [
  'Capturing Hindi / Hinglish / English Speech',
  'Extracting Trade, Skills & District (NLP)',
  'Computing Weighted NSQF Readiness & Gap Math',
  'Saving Passport ID & Matching Green Jobs'
];

const DISTRICTS = ['Jaipur', 'Jodhpur', 'Kota', 'Bhiwadi', 'Udaipur'];

const EXPERIENCE_OPTIONS = [
  { label: '0–1 yr (Fresher / ITI)', value: 1 },
  { label: '1–2 yrs Experience', value: 2 },
  { label: '2–4 yrs Experience', value: 3 },
  { label: '5+ yrs Senior Tech', value: 5 }
];

const TRADE_CARDS = [
  {
    id: 'electrician',
    icon: Zap,
    titleEn: 'Electrician',
    titleHi: 'इलेक्ट्रीशियन',
    target: 'Solar PV Installer',
    query: 'ITI Electrician hoon, house wiring aur multimeter aata hai'
  },
  {
    id: 'bike_mechanic',
    icon: Bike,
    titleEn: 'Bike Mechanic',
    titleHi: 'बाइक मैकेनिक',
    target: 'EV Battery Tech',
    query: 'Bike aur scooter repairing karta hoon, engine aur brake ka kaam aata hai'
  },
  {
    id: 'ac_technician',
    icon: Wind,
    titleEn: 'AC / Fridge Tech',
    titleHi: 'AC / फ्रिज टेक',
    target: 'Green HVAC Tech',
    query: 'AC aur fridge repair karta hoon, copper brazing aur gas charging aati hai'
  },
  {
    id: 'welder',
    icon: Flame,
    titleEn: 'Welder',
    titleHi: 'वेल्डर',
    target: 'Solar Structure Tech',
    query: 'Arc aur MIG welding karta hoon, steel fabrication aata hai'
  },
  {
    id: 'plumber',
    icon: Droplets,
    titleEn: 'Plumber',
    titleHi: 'प्लंबर',
    target: 'Greywater & Solar Tech',
    query: 'Plumber hoon, UPVC pipe fitting aur water tank ka kaam aata hai'
  },
  {
    id: 'agri_pump',
    icon: Sprout,
    titleEn: 'Agri-Pump Tech',
    titleHi: 'कृषि पंप टेक',
    target: 'PM-KUSUM Pump Tech',
    query: 'Kheti ke submersible water pump aur starter motor repair karta hoon'
  }
];

export default function VoiceOrb({
  lang,
  opportunities,
  catalog,
  onAnalyze,
  isLoading,
  pipelineStep
}: VoiceOrbProps) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [district, setDistrict] = useState('Jaipur');
  const [experienceYears, setExperienceYears] = useState(2);
  const [errorMsg, setErrorMsg] = useState('');
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const districts = catalog?.districts ?? DISTRICTS;
  const tradeCount = catalog?.trades.length ?? 12;

  const isHindi = lang === 'hi-IN';
  const isHinglish = lang === 'hinglish';

  const handleToggleMic = () => {
    setErrorMsg('');

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    setIsListening(true);
    recognitionRef.current = startVoiceRecognition({
      lang,
      onInterim: (text) => setTranscript(text),
      onFinal: (finalText) => {
        setTranscript(finalText);
        setIsListening(false);
        onAnalyze(finalText, district, experienceYears);
      },
      onEnd: () => setIsListening(false),
      onError: (err) => {
        setErrorMsg(err);
        setIsListening(false);
      }
    });
  };

  const handleSubmitText = (e: FormEvent) => {
    e.preventDefault();
    if (!transcript.trim() || isLoading) return;
    onAnalyze(transcript.trim(), district, experienceYears);
  };

  const handleTradeCardClick = (card: (typeof TRADE_CARDS)[number]) => {
    if (isLoading) return;
    const text = `${card.query} (${district}, ${experienceYears} years experience)`;
    setTranscript(isHindi ? `${card.titleHi} — ${district}` : `${card.titleEn} — ${district}`);
    onAnalyze(text, district, experienceYears);
  };

  const openRoles = opportunities?.openGreenRoles ?? 6950;
  const avgJump = opportunities?.avgPayJumpPercent ?? 68;
  const topDistricts = opportunities?.topDistricts ?? [
    { name: 'Jaipur', openRoles: 1850, focus: 'Solar PV & EV' },
    { name: 'Jodhpur', openRoles: 1620, focus: 'Solar Parks & Smart Grid' },
    { name: 'Bhiwadi', openRoles: 1410, focus: 'EV Fleet & Structure' },
    { name: 'Kota', openRoles: 1180, focus: 'Green HVAC & Solar' },
    { name: 'Udaipur', openRoles: 890, focus: 'PM-KUSUM & Plumbing' }
  ];

  return (
    <section className="workstation-shell">
      {/* Top Hero Strip */}
      <div className="workstation-header">
        <span className="hero-badge">
          <ShieldCheck size={14} />
          <span>
            {isHindi
              ? 'SCGJ और PMKVY 4.0 संरेखित • ग्रामीण व ITI युवाओं के लिए 100% फ्री'
              : isHinglish
                ? 'SCGJ & PMKVY 4.0 Aligned • Rural & ITI Youth ke liye Free'
                : 'SCGJ & PMKVY 4.0 Aligned • Free for Rural & ITI Youth'}
          </span>
        </span>

        <h1 className="hero-title">
          {isHindi
            ? 'बोलिए, आपने क्या काम या ट्रेड सीखा है?'
            : isHinglish
              ? 'Boliye, aapne kya kaam ya trade seekha hai?'
              : 'Speak your trade — unlock verified Solar, EV & Green-Tech jobs.'}
        </h1>
      </div>

      {/* Asymmetric 2-Column Field Workstation (60% Left / 40% Right) */}
      <div className="workstation-grid">
        {/* LEFT COLUMN (60%): Voice Intake Studio + Selectors + 6 Visual Trade Cards */}
        <div className="card intake-workstation">
          <div className="intake-studio-row">
            <button
              type="button"
              onClick={handleToggleMic}
              disabled={isLoading}
              className={`voice-orb ${isListening ? 'listening' : ''} ${isLoading ? 'analyzing' : ''}`}
              aria-label="Tap to Speak"
            >
              {isListening ? (
                <MicOff size={34} />
              ) : isLoading ? (
                <Cpu size={34} className="spin-slow" />
              ) : (
                <Mic size={34} />
              )}
            </button>

            <div className="intake-studio-copy">
              <span className="orb-label-btn">
                {isLoading
                  ? isHindi
                    ? 'आपका NSQF स्किल स्कोर बन रहा है...'
                    : 'Computing deterministic NSQF readiness...'
                  : isListening
                    ? isHindi
                      ? 'सुन रहा हूँ... हिंदी या हिंग्लिश में बोलिए'
                      : 'Listening... speak naturally'
                    : isHindi
                      ? 'बोलने के लिए माइक दबाएं (Tap to Speak)'
                      : isHinglish
                        ? 'Bolne ke liye mic dabayein (Tap to Speak)'
                        : 'Tap to Speak in Hindi, Hinglish, or English'}
              </span>
              <p className="intake-hint">
                {isHindi
                  ? 'बोलें या नीचे जिला, अनुभव चुनकर अपना काम लिखें।'
                  : 'Speak naturally, or pick your district & experience and type below.'}
              </p>
              {isListening && (
                <div className="wave-bars" aria-hidden="true">
                  <span /><span /><span /><span /><span />
                </div>
              )}
            </div>
          </div>

          {/* District & Experience Context Dropdowns */}
          <div className="context-selects-row">
            <label className="context-field">
              <span>{isHindi ? 'जिला चुनें (District)' : 'District'}</span>
              <select value={district} onChange={(e) => setDistrict(e.target.value)}>
                {districts.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>

            <label className="context-field">
              <span>{isHindi ? 'काम का अनुभव (Experience)' : 'Experience'}</span>
              <select
                value={experienceYears}
                onChange={(e) => setExperienceYears(Number(e.target.value))}
              >
                {EXPERIENCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
          </div>

          {/* Non-clipped Text Input */}
          <form onSubmit={handleSubmitText} className="transcript-form">
            <input
              type="text"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder={
                isHindi
                  ? 'जैसे: मैं वेल्डर हूँ कोटा से, 3 साल अनुभव'
                  : 'e.g., Main welder hoon Kota se, 3 saal anubhav'
              }
            />
            <button type="submit" disabled={!transcript.trim() || isLoading} className="btn-primary">
              <Send size={15} />
              <span>{isHindi ? 'जांचें' : 'Analyze'}</span>
            </button>
          </form>

          {errorMsg && <p className="error-text">{errorMsg}</p>}

          {isLoading && (
            <div className="pipeline-box" role="status" aria-live="polite">
              {PIPELINE_LABELS.map((label, idx) => (
                <div
                  key={label}
                  className={`pipeline-step ${idx < pipelineStep ? 'done' : idx === pipelineStep ? 'active' : ''}`}
                >
                  <span className="step-dot" />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          )}

          {/* 6 Visual Trade Cards */}
          <div className="trade-cards-block">
            <div className="trade-cards-head">
              <span>{isHindi ? `या अपना ट्रेड चुनें (${tradeCount} NSQF भूमिकाएँ):` : `Or Tap Your Trade (${tradeCount} NSQF Roles Supported):`}</span>
            </div>
            <div className="trade-cards-grid">
              {TRADE_CARDS.map((card) => {
                const Icon = card.icon;
                const liveRole = catalog?.trades.find((t) => t.tradeKey === card.id)?.matchedRole;
                return (
                  <button
                    type="button"
                    key={card.id}
                    disabled={isLoading}
                    className="trade-tile"
                    onClick={() => handleTradeCardClick(card)}
                  >
                    <div className="trade-tile-icon"><Icon size={18} /></div>
                    <div>
                      <strong>{isHindi ? card.titleHi : card.titleEn}</strong>
                      <span>→ {liveRole ? liveRole.split('(')[0].trim() : card.target}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (40%): Live Rajasthan Green-Opportunity Panel */}
        <aside className="card opportunity-panel" aria-label="Rajasthan Green Opportunities">
          <div className="opp-header">
            <span className="scgj-pill">LIVE RAJASTHAN DEMAND</span>
            <h2>{isHindi ? 'राजस्थान ग्रीन जॉब अवसर' : 'Rajasthan Green-Tech Snapshot'}</h2>
          </div>

          <div className="opp-kpi-pair">
            <div className="opp-stat-box highlight">
              <TrendingUp size={18} />
              <div>
                <strong>+{avgJump}% Avg</strong>
                <span>{isHindi ? 'सैलरी में उछाल' : 'Blue-to-Green Pay Jump'}</span>
              </div>
            </div>
            <div className="opp-stat-box">
              <MapPin size={18} />
              <div>
                <strong>{openRoles.toLocaleString('en-IN')}+</strong>
                <span>{isHindi ? 'सक्रिय ग्रीन नौकरियाँ' : 'Open Green Roles'}</span>
              </div>
            </div>
          </div>

          {opportunities && (
            <div className="opp-live-counts">
              <span>
                <CheckCircle2 size={13} /> {opportunities.candidatesAnalyzed} analyzed today
              </span>
              <span>
                <ShieldCheck size={13} /> {opportunities.verifiedWorkers} Level-1 verified
              </span>
              <span>
                <Zap size={13} /> {opportunities.applicationsCount} live applications
              </span>
            </div>
          )}

          {/* Top Hiring Districts */}
          <div className="opp-districts">
            <h3>{isHindi ? 'प्रमुख जिले व डिमांड' : 'Top Hiring Districts'}</h3>
            <div className="opp-district-list">
              {topDistricts.map((d) => (
                <div
                  key={d.name}
                  className={`opp-district-row ${d.name === district ? 'selected' : ''}`}
                >
                  <div>
                    <strong>{d.name}</strong>
                    <span>{d.focus}</span>
                  </div>
                  <span className="opp-role-count">{d.openRoles.toLocaleString('en-IN')} roles</span>
                </div>
              ))}
            </div>
          </div>

          {/* 3-Step Verification Path */}
          <div className="opp-steps-box">
            <h3>{isHindi ? '3-चरण वेरिफिकेशन पथ' : '3-Step Verification Path'}</h3>
            <ol className="opp-steps-list">
              <li>
                <Volume2 size={14} />
                <div>
                  <strong>1. Speak or Tap Trade</strong>
                  <span>Instant deterministic NSQF readiness & gap math</span>
                </div>
              </li>
              <li>
                <ShieldCheck size={14} />
                <div>
                  <strong>2. 30-Sec Audio Skill Check</strong>
                  <span>Answer 2/3 trade questions for +10% & Verified badge</span>
                </div>
              </li>
              <li>
                <QrCode size={14} />
                <div>
                  <strong>3. QR Skill Passport & 1-Tap Apply</strong>
                  <span>Works offline on 2G/4G & syncs live to Employers</span>
                </div>
              </li>
            </ol>
          </div>
        </aside>
      </div>
    </section>
  );
}
