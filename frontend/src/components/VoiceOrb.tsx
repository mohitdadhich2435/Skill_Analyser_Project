import { useState, useRef, type FormEvent } from 'react';
import {
  Mic, MicOff, Send, Cpu, Zap, Bike, Wind, Flame, Droplets, Sprout,
  ShieldCheck, TrendingUp, MapPin, CheckCircle2, QrCode, Volume2, VolumeX,
  Sparkles, X, Wrench, Hammer, CircuitBoard, ChevronDown, ChevronUp
} from 'lucide-react';
import { speakVernacular, stopSpeaking, startVoiceRecognition, type SpeechRecognitionInstance } from '../utils/voice';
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

const EXTRA_TRADE_CARDS = [
  {
    id: 'diesel_mechanic',
    icon: Wrench,
    titleEn: 'Diesel Mechanic',
    titleHi: 'डीज़ल मैकेनिक',
    target: 'EV Drivetrain Tech',
    query: 'Diesel engine aur heavy tractor mechanical repair karta hoon'
  },
  {
    id: 'fitter',
    icon: Hammer,
    titleEn: 'Industrial Fitter',
    titleHi: 'फिटर',
    target: 'Solar Torque Fitter',
    query: 'ITI Fitter hoon, mechanical assembly, blueprint aur torque wrench aata hai'
  },
  {
    id: 'mason',
    icon: Hammer,
    titleEn: 'Mason / Civil',
    titleHi: 'राजमिस्त्री',
    target: 'Solar Civil Foundation',
    query: 'Construction mason hoon, PCC foundation aur shuttering ka kaam aata hai'
  },
  {
    id: 'electronics_repair',
    icon: CircuitBoard,
    titleEn: 'Electronics Tech',
    titleHi: 'इलेक्ट्रॉनिक्स टेक',
    target: 'Inverter PCB Tech',
    query: 'TV inverter PCB soldering aur fault testing karta hoon'
  },
  {
    id: 'solar_helper',
    icon: Sprout,
    titleEn: 'Helper / Labour',
    titleHi: 'सहायक / हेल्पर',
    target: 'Solar Mounting Helper',
    query: 'Site helper hoon, solar panel cleaning aur module shifting seekhna hai'
  },
  {
    id: 'wind_technician',
    icon: Wind,
    titleEn: 'Tower / Rigging',
    titleHi: 'टावर तकनीशियन',
    target: 'Wind Blade Maintenance',
    query: 'Height rigging, harness safety aur tower bolting ka anubhav hai'
  }
];

const QUICK_PHRASES = [
  { label: 'ITI Electrician', text: 'ITI Electrician hoon, house wiring aur multimeter aata hai' },
  { label: 'Bike Mechanic', text: 'Bike aur scooter repairing karta hoon, 3 saal anubhav' },
  { label: 'AC & Fridge Tech', text: 'AC aur fridge gas charging aur copper brazing karta hoon' },
  { label: 'Welder (Kota)', text: 'Main welder hoon Kota se, arc welding aata hai' }
];

function getTimeGreeting(isHindi: boolean) {
  const hr = new Date().getHours();
  if (hr < 12) return isHindi ? 'सुप्रभात' : 'Good Morning';
  if (hr < 17) return isHindi ? 'नमस्कार' : 'Good Afternoon';
  return isHindi ? 'शुभ संध्या' : 'Good Evening';
}

export default function VoiceOrb({
  lang,
  opportunities,
  catalog,
  onAnalyze,
  isLoading,
  pipelineStep
}: VoiceOrbProps) {
  const [isListening, setIsListening] = useState(false);
  const [isGuideSpeaking, setIsGuideSpeaking] = useState(false);
  const [showAllTrades, setShowAllTrades] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [district, setDistrict] = useState('Jaipur');
  const [experienceYears, setExperienceYears] = useState(2);
  const [errorMsg, setErrorMsg] = useState('');
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const districts = catalog?.districts ?? DISTRICTS;
  const tradeCount = catalog?.trades.length ?? 12;

  const isHindi = lang === 'hi-IN';
  const isHinglish = lang === 'hinglish';
  const greeting = getTimeGreeting(isHindi);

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

  const handleToggleGuideAudio = () => {
    if (isGuideSpeaking) {
      stopSpeaking();
      setIsGuideSpeaking(false);
      return;
    }
    const text = isHindi
      ? 'नमस्ते! माइक बटन दबाकर अपना काम और जिला बोलें, या नीचे दिए गए ट्रेड कार्ड पर क्लिक करें। आपको तुरंत सोलर और ईवी नौकरी की तैयारी और पासपोर्ट मिलेगा।'
      : isHinglish
        ? 'Namaste! Mic dabakar apna kaam aur zila bolein, ya neeche diye trade card par tap karein. Turant aapka skill score aur QR passport ban jayega.'
        : 'Welcome to GreenSetu! Tap the mic and describe your trade in your own words, or tap any trade tile below for an instant NSQF skill match.';
    speakVernacular(text, lang, {
      onStart: () => setIsGuideSpeaking(true),
      onEnd: () => setIsGuideSpeaking(false)
    });
  };

  const handleQuickDemo = () => {
    if (isLoading) return;
    const allCards = [...TRADE_CARDS, ...EXTRA_TRADE_CARDS];
    const picked = allCards[Math.floor(Math.random() * allCards.length)];
    handleTradeCardClick(picked);
  };

  const visibleTradeCards = showAllTrades ? [...TRADE_CARDS, ...EXTRA_TRADE_CARDS] : TRADE_CARDS;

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
      {/* Compact Hero Strip + Quick Action Buttons */}
      <div className="workstation-header">
        <div className="hero-top-row">
          <span className="hero-badge">
            <ShieldCheck size={13} />
            <span>
              {isHindi
                ? 'SCGJ & PMKVY 4.0 संरेखित • 100% फ्री'
                : isHinglish
                  ? 'SCGJ & PMKVY 4.0 Aligned • Rural & ITI ke liye Free'
                  : 'SCGJ & PMKVY 4.0 Aligned • Free for Rural & ITI Youth'}
            </span>
          </span>

          <div className="hero-quick-actions">
            <button
              type="button"
              className={`btn-audio btn-nav-sm ${isGuideSpeaking ? 'speaking' : ''}`}
              onClick={handleToggleGuideAudio}
            >
              {isGuideSpeaking ? <VolumeX size={14} /> : <Volume2 size={14} />}
              <span>{isGuideSpeaking ? 'Stop Audio' : isHindi ? 'कैसे इस्तेमाल करें?' : 'Audio Guide'}</span>
            </button>

            <button
              type="button"
              className="btn-secondary btn-nav-sm"
              disabled={isLoading}
              onClick={handleQuickDemo}
            >
              <Sparkles size={14} />
              <span>{isHindi ? 'डेमो चलाएं' : 'Try Random Demo'}</span>
            </button>
          </div>
        </div>

        <h1 className="hero-title">
          {isHindi ? (
            <>{greeting} — बोलिए, आपने क्या <em>काम या हुनर</em> सीखा है?</>
          ) : isHinglish ? (
            <>{greeting} — boliye, aapne kya <em>kaam ya hunar</em> seekha hai?</>
          ) : (
            <>{greeting} — turn the skills in your <em>hands</em> into verified Green-Tech pay.</>
          )}
        </h1>
        <p className="hero-human-sub">
          {isHindi
            ? 'आपके हाथों का अनुभव पहले से कीमती है — बस अपनी आवाज़ में बताएं या नीचे से ट्रेड चुनें।'
            : isHinglish
              ? 'Aapke haathon ka kaam keemti hai — bolkar batayein ya neeche trade tap karein.'
              : 'Speak naturally in Hindi or Hinglish, or tap your trade below for instant SCGJ job matching.'}
        </p>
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

          {/* Non-clipped Text Input with Clear Button + Quick Phrase Chips */}
          <form onSubmit={handleSubmitText} className="transcript-form">
            <div className="transcript-input-wrap">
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
              {transcript && (
                <button
                  type="button"
                  className="input-clear-btn"
                  onClick={() => setTranscript('')}
                  aria-label="Clear text"
                  title="Clear"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <button type="submit" disabled={!transcript.trim() || isLoading} className="btn-primary">
              <Send size={15} />
              <span>{isHindi ? 'जांचें' : 'Analyze'}</span>
            </button>
          </form>

          <div className="quick-phrase-chips">
            {QUICK_PHRASES.map((p) => (
              <button
                key={p.label}
                type="button"
                className="phrase-chip"
                onClick={() => setTranscript(p.text)}
              >
                + {p.label}
              </button>
            ))}
          </div>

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

          {/* Visual Trade Cards (6 default, expandable to all 12 NSQF trades) */}
          <div className="trade-cards-block">
            <div className="trade-cards-head">
              <span>{isHindi ? `अपना ट्रेड चुनें (${tradeCount} NSQF भूमिकाएँ):` : `Or 1-Tap Your Trade (${tradeCount} NSQF Roles):`}</span>
              <button
                type="button"
                className="btn-small"
                onClick={() => setShowAllTrades((prev) => !prev)}
              >
                {showAllTrades ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                <span>{showAllTrades ? 'Compact (Top 6)' : `View All ${tradeCount}`}</span>
              </button>
            </div>
            <div className="trade-cards-grid">
              {visibleTradeCards.map((card) => {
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
                    <div className="trade-tile-icon"><Icon size={17} /></div>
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

          {/* Clickable Top Hiring Districts */}
          <div className="opp-districts">
            <h3>
              <span>{isHindi ? 'जिला चुनें (टैप करें)' : 'Tap District to Filter'}</span>
              <span style={{ fontSize: '0.68rem', color: 'var(--forest)' }}>{district} selected</span>
            </h3>
            <div className="opp-district-list">
              {topDistricts.map((d) => (
                <button
                  type="button"
                  key={d.name}
                  onClick={() => setDistrict(d.name)}
                  className={`opp-district-row ${d.name === district ? 'selected' : ''}`}
                >
                  <div>
                    <strong>{d.name}</strong>
                    <span>{d.focus}</span>
                  </div>
                  <span className="opp-role-count">{d.openRoles.toLocaleString('en-IN')} roles</span>
                </button>
              ))}
            </div>
          </div>

          {/* Human Field Story */}
          <div className="human-story-card">
            <div className="story-avatar">MJ</div>
            <div>
              <p className="story-quote">
                “Main Chomu mein motor-pump repair karta tha (₹11,500). 12 din ke free PM-KUSUM lab ke baad ab ₹22,500/mo milte hain.”
              </p>
              <span className="story-by">— Mahesh Jat, Solar Pump Tech • Jaipur Rural</span>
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
