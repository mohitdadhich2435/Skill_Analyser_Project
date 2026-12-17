import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extractTradeEntities } from './services/nlpExtractor.js';
import { scoreCandidateDeterministically } from './services/skillScorer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PORT = Number(process.env.PORT || 5000);
const CATALOG_PATH = path.resolve(__dirname, 'data/nsqfCatalog.json');
const QUESTIONS_PATH = path.resolve(__dirname, 'data/tradeQuestions.json');
const DEFAULT_STORE_PATH = path.resolve(__dirname, 'data/store.json');

const nsqfCatalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
const tradeQuestions = JSON.parse(fs.readFileSync(QUESTIONS_PATH, 'utf8'));
const VALID_TRADE_KEYS = Object.keys(nsqfCatalog);

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS'
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) {
      throw Object.assign(new Error('Payload too large'), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { statusCode: 400 });
  }
}

export class PersistentStore {
  constructor(storePath = DEFAULT_STORE_PATH) {
    this.storePath = storePath;
    this.queue = Promise.resolve();
    this.ensureReady();
  }

  ensureReady() {
    const dir = path.dirname(this.storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.storePath)) {
      const initial = { nextPassportSeq: 1041, candidates: [], applications: [] };
      fs.writeFileSync(this.storePath, JSON.stringify(initial, null, 2), 'utf8');
    }
  }

  async read() {
    const raw = await fsp.readFile(this.storePath, 'utf8');
    return JSON.parse(raw);
  }

  async transact(mutator) {
    const run = this.queue.then(async () => {
      const store = await this.read();
      const result = await mutator(store);
      const tmp = `${this.storePath}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify(store, null, 2), 'utf8');
      await fsp.rename(tmp, this.storePath);
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }
}

export function createRequestHandler(store) {
  return async function handleRequest(req, res) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS'
      });
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    try {
      // 1. GET /api/health
      if (req.method === 'GET' && pathname === '/api/health') {
        const db = await store.read();
        return sendJson(res, 200, {
          ok: true,
          candidatesCount: db.candidates.length,
          applicationsCount: db.applications.length
        });
      }

      // 1b. GET /api/opportunities (Live Rajasthan Green-Opportunity Panel)
      if (req.method === 'GET' && pathname === '/api/opportunities') {
        const db = await store.read();
        const verifiedWorkers = db.candidates.filter(
          (c) => c.verificationLevel === 'Level 1 Verified'
        ).length;
        return sendJson(res, 200, {
          avgPayJumpPercent: 68,
          openGreenRoles: 6950 + db.applications.length,
          tradesSupported: VALID_TRADE_KEYS.length,
          candidatesAnalyzed: db.candidates.length,
          verifiedWorkers,
          applicationsCount: db.applications.length,
          topDistricts: [
            { name: 'Jaipur', openRoles: 1850, focus: 'Solar PV & EV' },
            { name: 'Jodhpur', openRoles: 1620, focus: 'Solar Parks & Smart Grid' },
            { name: 'Bhiwadi', openRoles: 1410, focus: 'EV Fleet & Structure' },
            { name: 'Kota', openRoles: 1180, focus: 'Green HVAC & Solar' },
            { name: 'Udaipur', openRoles: 890, focus: 'PM-KUSUM & Plumbing' }
          ]
        });
      }

      // 2. POST /api/analyze
      if (req.method === 'POST' && pathname === '/api/analyze') {
        const body = await readJsonBody(req);
        const transcript = String(body.transcript || '').trim();
        if (!transcript) {
          return sendJson(res, 400, { error: 'Please speak or type your trade experience' });
        }

        const hints = {
          district: body.district ? String(body.district).trim() : undefined,
          experienceYears:
            body.experienceYears !== undefined && body.experienceYears !== ''
              ? Number(body.experienceYears)
              : undefined
        };
        const extracted = await extractTradeEntities(transcript, VALID_TRADE_KEYS, hints);
        const scored = scoreCandidateDeterministically(extracted, nsqfCatalog);

        const savedProfile = await store.transact((db) => {
          db.nextPassportSeq = (db.nextPassportSeq || 1040) + 1;
          const candidateId = `cand-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          const passportId = `GS-2026-${db.nextPassportSeq}`;
          const record = {
            candidateId,
            passportId,
            ...scored,
            createdAt: new Date().toISOString()
          };
          db.candidates.unshift(record);
          return record;
        });

        return sendJson(res, 201, savedProfile);
      }

      // 3. GET /api/verify/:tradeKey
      if (req.method === 'GET' && pathname.startsWith('/api/verify/')) {
        const tradeKey = decodeURIComponent(pathname.replace('/api/verify/', ''));
        const list = tradeQuestions[tradeKey] || tradeQuestions.default;
        const sanitized = list.map(({ id, questionEn, questionHi, options }) => ({
          id,
          questionEn,
          questionHi,
          options
        }));
        return sendJson(res, 200, { tradeKey, questions: sanitized });
      }

      // 4. POST /api/candidates/:id/verify
      const verifyMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/verify$/);
      if (req.method === 'POST' && verifyMatch) {
        const candidateId = decodeURIComponent(verifyMatch[1]);
        const body = await readJsonBody(req);
        const answers = body.answers || {};

        const result = await store.transact((db) => {
          const cand = db.candidates.find((c) => c.candidateId === candidateId);
          if (!cand) {
            throw Object.assign(new Error('Candidate record not found'), { statusCode: 404 });
          }

          const qList = tradeQuestions[cand.tradeKey] || tradeQuestions.default;
          let correctCount = 0;
          for (const q of qList) {
            if (answers[q.id] && answers[q.id] === q.correctOptionId) {
              correctCount += 1;
            }
          }

          const passed = correctCount >= 2;
          if (passed && cand.verificationLevel !== 'Level 1 Verified') {
            cand.verificationLevel = 'Level 1 Verified';
            cand.verificationBonus = 10;
            cand.readinessScore = Math.min(98, cand.baseReadiness + 10);

            // Sync verification status to any already-submitted applications
            for (const app of db.applications) {
              if (app.candidateId === candidateId) {
                app.verified = true;
                app.verificationLevel = 'Level 1 Verified';
                app.readiness = Math.min(98, app.readiness + 10);
              }
            }
          }

          return {
            passed,
            correctCount,
            totalQuestions: qList.length,
            verificationLevel: cand.verificationLevel,
            verificationBonus: cand.verificationBonus,
            readinessScore: cand.readinessScore
          };
        });

        return sendJson(res, 200, result);
      }

      // 5. POST /api/applications
      if (req.method === 'POST' && pathname === '/api/applications') {
        const body = await readJsonBody(req);
        const candidateName = String(body.candidateName || '').trim();
        const phone = String(body.phone || '').trim();
        if (!candidateName || !phone || !body.jobId) {
          return sendJson(res, 400, { error: 'candidateName, phone, and jobId are required' });
        }

        const application = await store.transact((db) => {
          const existing = db.applications.find(
            (a) => a.candidateId === body.candidateId && a.jobId === body.jobId
          );
          if (existing) {
            return existing;
          }

          const cand = db.candidates.find((c) => c.candidateId === body.candidateId);
          const created = {
            id: `app-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            candidateId: body.candidateId || 'walkin',
            passportId: body.passportId || cand?.passportId || 'GS-2026-1000',
            candidateName,
            phone,
            tradeKey: cand?.tradeKey || body.tradeKey || 'electrician',
            tradeLabel: cand?.extracted?.tradeLabel || body.tradeLabel || 'Skilled Trade',
            district: cand?.extracted?.district || body.district || 'Jaipur',
            jobId: String(body.jobId),
            company: String(body.company || 'Green Employer'),
            role: String(body.role || 'Green-Tech Technician'),
            salary: String(body.salary || ''),
            readiness: Number(body.readiness || cand?.readinessScore || 70),
            verified: Boolean(body.verified || cand?.verificationLevel === 'Level 1 Verified'),
            verificationLevel:
              body.verificationLevel || cand?.verificationLevel || 'Self-Reported',
            status: 'Applied',
            appliedAt: new Date().toISOString()
          };

          db.applications.unshift(created);
          return created;
        });

        return sendJson(res, 201, { application });
      }

      // 6a. GET /api/applications/by-candidate/:candidateId
      if (req.method === 'GET' && pathname.startsWith('/api/applications/by-candidate/')) {
        const candidateId = decodeURIComponent(
          pathname.replace('/api/applications/by-candidate/', '')
        );
        const db = await store.read();
        const applications = db.applications.filter((a) => a.candidateId === candidateId);
        return sendJson(res, 200, { applications });
      }

      // 6b. GET /api/employer/applications
      if (req.method === 'GET' && pathname === '/api/employer/applications') {
        const verifiedOnly = url.searchParams.get('verifiedOnly') === 'true';
        const db = await store.read();
        const applications = verifiedOnly
          ? db.applications.filter((a) => a.verified)
          : db.applications;
        return sendJson(res, 200, { applications });
      }

      // 6c. PATCH /api/applications/:id
      if (req.method === 'PATCH' && pathname.startsWith('/api/applications/')) {
        const appId = decodeURIComponent(pathname.replace('/api/applications/', ''));
        const body = await readJsonBody(req);
        if (!['Applied', 'Shortlisted', 'Interview Scheduled'].includes(body.status)) {
          return sendJson(res, 400, { error: 'Invalid status value' });
        }

        const updated = await store.transact((db) => {
          const target = db.applications.find((a) => a.id === appId);
          if (!target) {
            throw Object.assign(new Error('Application not found'), { statusCode: 404 });
          }
          target.status = body.status;
          return target;
        });

        return sendJson(res, 200, { application: updated });
      }

      return sendJson(res, 404, { error: `Not found: ${req.method} ${pathname}` });
    } catch (err) {
      return sendJson(res, err?.statusCode || 500, {
        error: err?.message || 'Internal Server Error'
      });
    }
  };
}

export function createAppServer(storePath = DEFAULT_STORE_PATH) {
  const store = new PersistentStore(storePath);
  const handler = createRequestHandler(store);
  return { server: http.createServer(handler), store };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { server } = createAppServer();
  server.listen(DEFAULT_PORT, () => {
    console.log(`[GreenSetu API] Listening on http://localhost:${DEFAULT_PORT}`);
  });
}
