# GreenSetu — Vernacular Green-Collar Skill Bridge

GreenSetu is a daylight field-utility web application with **2 deeply connected workspaces**:
1. **Worker Voice Workspace** (zero login wall, Hindi/Hinglish/English speech & text intake, 12-trade deterministic NSQF scoring, 3-question spoken trade verification, offline application queue, and QR Skill Passport).
2. **Employer Portal** (live backend-persisted applicant pipeline with Verified Only filtering and Shortlist / Interview status updates that reflect immediately on the Worker screen).

---

## Architecture

```
backend/
├── server.js                    # Persistent REST API (http://localhost:5000)
├── data/
│   ├── nsqfCatalog.json         # 12 Indian blue-collar trades -> green roles, weighted skills, certs, jobs
│   ├── tradeQuestions.json      # 3 Hindi/English oral verification questions per trade
│   └── store.json               # Persistent candidates & job applications
├── services/
│   ├── nlpExtractor.js          # Gemini JSON extraction + rule-based Hindi/English fallback
│   └── skillScorer.js           # Deterministic weighted readiness & gap math
└── tests/
    └── api.test.js              # Automated node:test integration suite

frontend/
└── src/
    ├── App.tsx                  # Sticky 64px daylight navbar + online/offline auto-sync
    ├── components/
    │   ├── VoiceOrb.tsx         # Screen 1: Tap to Speak + transcript + 3 example phrases
    │   ├── SkillDashboard.tsx   # Radar chart, micro-cert simulator, 3-Q verify modal, apply modal, QR passport
    │   ├── EmployerPortal.tsx   # Live applicants table + Shortlist / Schedule actions
    │   └── ErrorBoundary.tsx
    ├── services/apiClient.ts
    └── utils/offlineQueue.ts    # localStorage queue + auto-flush on window 'online'
```

---

## Running & Demoing

### 1. Start the Backend API (Port `5000`)
```powershell
cd backend
npm test     # Verify 12-trade scorer, 3-Q verification, and persistence
npm start    # Starts http://localhost:5000
```

### 2. Run Production Preview (Port `4173`) or Dev (`5173`)
```powershell
cd frontend
npm run build
npm run preview
```
Open `http://localhost:4173/` (clean production build without Vite DevTools) or `http://localhost:5173/`.
