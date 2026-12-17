import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extractTradeEntities } from './services/nlpExtractor.js';
import { scoreCandidateDeterministically } from './services/skillScorer.js';
import { hashPassword, signUserToken, verifyPassword, verifyUserToken } from './services/authHelper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PORT = Number(process.env.PORT || 5000);
const CATALOG_PATH = path.resolve(__dirname, 'data/nsqfCatalog.json');
const QUESTIONS_PATH = path.resolve(__dirname, 'data/tradeQuestions.json');
const DEFAULT_STORE_PATH = path.resolve(__dirname, 'data/store.json');
const FRONTEND_DIST_DIR = path.resolve(__dirname, '../frontend/dist');

const nsqfCatalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
const tradeQuestions = JSON.parse(fs.readFileSync(QUESTIONS_PATH, 'utf8'));
const VALID_TRADE_KEYS = Object.keys(nsqfCatalog);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon'
};

function buildSeedUsers() {
  const demoPwdHash = hashPassword('demo123');
  return [
    {
      userId: 'user-demo-rajesh',
      name: 'Rajesh Sharma',
      phoneOrEmail: '9829011204',
      passwordHash: demoPwdHash,
      tradeKey: 'electrician',
      district: 'Jaipur',
      experienceYears: 4,
      knowledgeLevel: 'advanced',
      knownSkills: ['AC House Wiring', 'Multimeter Diagnostics', 'Circuit Safety & PPE', 'DC-to-AC String Inverters'],
      createdAt: '2026-12-17T08:00:00.000Z'
    },
    {
      userId: 'user-demo-ramesh',
      name: 'Ramesh Choudhary',
      phoneOrEmail: '9829022334',
      passwordHash: demoPwdHash,
      tradeKey: 'welder',
      district: 'Kota',
      experienceYears: 1,
      knowledgeLevel: 'beginner',
      knownSkills: ['Arc / MIG Structural Welding'],
      createdAt: '2026-12-17T09:00:00.000Z'
    }
  ];
}

function sanitizeUser(u) {
  if (!u) return null;
  const copy = { ...u };
  delete copy.passwordHash;
  return copy;
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS'
  });
  res.end(JSON.stringify(payload));
}

async function tryServeFrontendAsset(pathname, res) {
  if (!fs.existsSync(FRONTEND_DIST_DIR)) return false;
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.resolve(FRONTEND_DIST_DIR, `.${safePath}`);
  if (!resolved.startsWith(FRONTEND_DIST_DIR)) return false;

  let fileToServe = resolved;
  if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
    fileToServe = path.join(FRONTEND_DIST_DIR, 'index.html');
  }
  if (!fs.existsSync(fileToServe)) return false;

  const ext = path.extname(fileToServe).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const data = await fsp.readFile(fileToServe);
  res.writeHead(200, { 'Content-Type': contentType });
  res.end(data);
  return true;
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
      const initial = {
        nextPassportSeq: 1041,
        users: buildSeedUsers(),
        candidates: [],
        applications: []
      };
      fs.writeFileSync(this.storePath, JSON.stringify(initial, null, 2), 'utf8');
    } else {
      try {
        const current = JSON.parse(fs.readFileSync(this.storePath, 'utf8'));
        if (!Array.isArray(current.users) || current.users.length === 0) {
          current.users = buildSeedUsers();
          fs.writeFileSync(this.storePath, JSON.stringify(current, null, 2), 'utf8');
        }
      } catch {
        // Ignore parse error during init check
      }
    }
  }

  async read() {
    const raw = await fsp.readFile(this.storePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.users)) parsed.users = buildSeedUsers();
    if (!Array.isArray(parsed.candidates)) parsed.candidates = [];
    if (!Array.isArray(parsed.applications)) parsed.applications = [];
    return parsed;
  }

  async transact(mutator) {
    const run = this.queue.then(async () => {
      const store = await this.read();
      const result = await mutator(store);
      const tmp = `${this.storePath}.tmp`;
      const serialized = JSON.stringify(store, null, 2);
      await fsp.writeFile(tmp, serialized, 'utf8');
      try {
        await fsp.rename(tmp, this.storePath);
      } catch {
        // Fallback when Windows/OneDrive briefly locks target file during rename
        await fsp.writeFile(this.storePath, serialized, 'utf8');
        await fsp.unlink(tmp).catch(() => {});
      }
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }
}

function buildCapabilityProfileForUser(db, user, customTranscript) {
  const roleEntry = nsqfCatalog[user.tradeKey] || nsqfCatalog.electrician;
  const extracted = {
    tradeKey: roleEntry.tradeKey,
    education: user.knowledgeLevel === 'advanced' ? 'ITI / Senior Trade' : 'Skilled Trade Experience',
    experienceYears: Number(user.experienceYears ?? 2),
    knowledgeLevel: user.knowledgeLevel || 'intermediate',
    detectedSkills: Array.isArray(user.knownSkills) ? user.knownSkills : [],
    district: user.district || 'Jaipur',
    extractorSource: customTranscript ? 'rule-engine' : 'user-capability-profile'
  };

  const scored = scoreCandidateDeterministically(extracted, nsqfCatalog, user);
  db.nextPassportSeq = (db.nextPassportSeq || 1040) + 1;
  const candidateId = `cand-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const passportId = `GS-2026-${db.nextPassportSeq}`;
  const record = {
    candidateId,
    passportId,
    userId: user.userId,
    workerName: user.name,
    workerPhone: user.phoneOrEmail,
    selectedCertIds: [],
    ...scored,
    createdAt: new Date().toISOString()
  };
  db.candidates.unshift(record);
  return record;
}

export function createRequestHandler(store) {
  async function getAuthenticatedUser(req, db) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) return null;
    const decoded = verifyUserToken(auth.slice(7).trim());
    if (!decoded?.userId) return null;
    return db.users.find((u) => u.userId === decoded.userId) || null;
  }

  return async function handleRequest(req, res) {
    const startMs = Date.now();
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS'
      });
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    if (pathname.startsWith('/api') && typeof res.on === 'function') {
      res.on('finish', () => {
        const elapsed = Date.now() - startMs;
        console.log(`[GreenSetu API] ${req.method} ${pathname} -> ${res.statusCode} (${elapsed}ms)`);
      });
    }

    try {
      // Serve built frontend if non-API browser request
      if (req.method === 'GET' && !pathname.startsWith('/api')) {
        const served = await tryServeFrontendAsset(pathname, res);
        if (served) return;
      }

      // 1. GET /api/health
      if (req.method === 'GET' && pathname === '/api/health') {
        const db = await store.read();
        return sendJson(res, 200, {
          ok: true,
          usersCount: db.users.length,
          candidatesCount: db.candidates.length,
          applicationsCount: db.applications.length
        });
      }

      // 1b. GET /api/catalog
      if (req.method === 'GET' && pathname === '/api/catalog') {
        const trades = VALID_TRADE_KEYS.map((key) => {
          const item = nsqfCatalog[key];
          return {
            tradeKey: item.tradeKey,
            tradeLabel: item.tradeLabel,
            matchedRole: item.matchedRole,
            scgjCode: item.scgjCode,
            projectedSalary: item.projectedSalary,
            requiredSkills: item.requiredSkills.map((s) => s.name)
          };
        });
        return sendJson(res, 200, {
          districts: ['Jaipur', 'Jodhpur', 'Kota', 'Bhiwadi', 'Udaipur'],
          trades
        });
      }

      // 1c. GET /api/opportunities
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

      // === AUTHENTICATION ENDPOINTS ===
      if (req.method === 'GET' && pathname === '/api/auth/demo-users') {
        const db = await store.read();
        return sendJson(res, 200, {
          users: db.users.slice(0, 4).map(sanitizeUser)
        });
      }

      if (req.method === 'POST' && pathname === '/api/auth/register') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim();
        const phoneOrEmail = String(body.phoneOrEmail || '').trim();
        const password = String(body.password || '');
        const tradeKey = VALID_TRADE_KEYS.includes(body.tradeKey) ? body.tradeKey : 'electrician';
        const district = String(body.district || 'Jaipur').trim();
        const experienceYears = Math.min(25, Math.max(0, Number(body.experienceYears ?? 2)));
        const knowledgeLevel = ['beginner', 'intermediate', 'advanced'].includes(body.knowledgeLevel)
          ? body.knowledgeLevel
          : 'intermediate';
        const knownSkills = Array.isArray(body.knownSkills) ? body.knownSkills.map(String) : [];

        if (!name || !phoneOrEmail || password.length < 4) {
          return sendJson(res, 400, {
            error: 'Name, phone/email, and password (min 4 chars) are required'
          });
        }

        const { user, profile } = await store.transact((db) => {
          const exists = db.users.find(
            (u) => u.phoneOrEmail.toLowerCase() === phoneOrEmail.toLowerCase()
          );
          if (exists) {
            throw Object.assign(new Error('Account with this phone or email already exists'), {
              statusCode: 409
            });
          }

          const newUser = {
            userId: `user-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            name,
            phoneOrEmail,
            passwordHash: hashPassword(password),
            tradeKey,
            district,
            experienceYears,
            knowledgeLevel,
            knownSkills,
            createdAt: new Date().toISOString()
          };
          db.users.unshift(newUser);
          const initialProfile = buildCapabilityProfileForUser(db, newUser, false);
          return { user: sanitizeUser(newUser), profile: initialProfile };
        });

        const token = signUserToken({ userId: user.userId });
        return sendJson(res, 201, { token, user, profile });
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const result = await store.transact((db) => {
          const user = body.demoUserId
            ? db.users.find((u) => u.userId === body.demoUserId)
            : db.users.find(
                (u) =>
                  u.phoneOrEmail.toLowerCase() ===
                  String(body.phoneOrEmail || '').trim().toLowerCase()
              );

          if (!user) {
            throw Object.assign(new Error('User account not found'), { statusCode: 401 });
          }
          if (!body.demoUserId && !verifyPassword(body.password, user.passwordHash)) {
            throw Object.assign(new Error('Incorrect password'), { statusCode: 401 });
          }

          let profile = db.candidates.find((c) => c.userId === user.userId);
          if (!profile) {
            profile = buildCapabilityProfileForUser(db, user, false);
          }
          return { user: sanitizeUser(user), profile };
        });

        const token = signUserToken({ userId: result.user.userId });
        return sendJson(res, 200, { token, ...result });
      }

      if (req.method === 'GET' && pathname === '/api/auth/me') {
        const db = await store.read();
        const user = await getAuthenticatedUser(req, db);
        if (!user) {
          return sendJson(res, 401, { error: 'Not authenticated' });
        }
        const profile = db.candidates.find((c) => c.userId === user.userId) || null;
        return sendJson(res, 200, { user: sanitizeUser(user), profile });
      }

      if (req.method === 'GET' && pathname === '/api/auth/history') {
        const db = await store.read();
        const user = await getAuthenticatedUser(req, db);
        if (!user) {
          return sendJson(res, 401, { error: 'Not authenticated' });
        }
        const candidates = db.candidates.filter((c) => c.userId === user.userId);
        const candidateIds = new Set(candidates.map((c) => c.candidateId));
        const applications = db.applications.filter(
          (a) =>
            candidateIds.has(a.candidateId) ||
            a.phone === user.phoneOrEmail ||
            a.candidateName.toLowerCase() === user.name.toLowerCase()
        );
        return sendJson(res, 200, { user: sanitizeUser(user), candidates, applications });
      }

      if (req.method === 'PATCH' && pathname === '/api/auth/capabilities') {
        const body = await readJsonBody(req);
        const updated = await store.transact((db) => {
          const authHeader = req.headers.authorization || '';
          const decoded = authHeader.startsWith('Bearer ')
            ? verifyUserToken(authHeader.slice(7).trim())
            : null;
          const user = decoded?.userId
            ? db.users.find((u) => u.userId === decoded.userId)
            : null;

          if (!user) {
            throw Object.assign(new Error('Please sign in to save your capabilities'), {
              statusCode: 401
            });
          }

          if (body.tradeKey && VALID_TRADE_KEYS.includes(body.tradeKey)) {
            user.tradeKey = body.tradeKey;
          }
          if (body.district) user.district = String(body.district).trim();
          if (body.experienceYears !== undefined) {
            user.experienceYears = Math.min(25, Math.max(0, Number(body.experienceYears)));
          }
          if (['beginner', 'intermediate', 'advanced'].includes(body.knowledgeLevel)) {
            user.knowledgeLevel = body.knowledgeLevel;
          }
          if (Array.isArray(body.knownSkills)) {
            user.knownSkills = body.knownSkills.map(String);
          }

          const newProfile = buildCapabilityProfileForUser(db, user, false);
          return { user: sanitizeUser(user), profile: newProfile };
        });

        return sendJson(res, 200, updated);
      }

      // 2. POST /api/analyze
      if (req.method === 'POST' && pathname === '/api/analyze') {
        const body = await readJsonBody(req);
        const transcript = String(body.transcript || '').trim();
        if (!transcript) {
          return sendJson(res, 400, { error: 'Please speak or type your trade experience' });
        }

        const dbRead = await store.read();
        const signedInUser = await getAuthenticatedUser(req, dbRead);

        const hints = {
          district: body.district
            ? String(body.district).trim()
            : signedInUser?.district,
          experienceYears:
            body.experienceYears !== undefined && body.experienceYears !== ''
              ? Number(body.experienceYears)
              : signedInUser?.experienceYears
        };
        const extracted = await extractTradeEntities(transcript, VALID_TRADE_KEYS, hints);
        const scored = scoreCandidateDeterministically(extracted, nsqfCatalog, signedInUser);

        const savedProfile = await store.transact((db) => {
          db.nextPassportSeq = (db.nextPassportSeq || 1040) + 1;
          const candidateId = `cand-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          const passportId = `GS-2026-${db.nextPassportSeq}`;
          const record = {
            candidateId,
            passportId,
            ...(signedInUser
              ? {
                  userId: signedInUser.userId,
                  workerName: signedInUser.name,
                  workerPhone: signedInUser.phoneOrEmail
                }
              : {}),
            selectedCertIds: [],
            ...scored,
            createdAt: new Date().toISOString()
          };
          db.candidates.unshift(record);
          return record;
        });

        return sendJson(res, 201, savedProfile);
      }

      // 2b. GET /api/candidates/:id
      if (req.method === 'GET' && pathname.match(/^\/api\/candidates\/[^/]+$/)) {
        const candidateId = decodeURIComponent(pathname.replace('/api/candidates/', ''));
        const db = await store.read();
        const cand = db.candidates.find((c) => c.candidateId === candidateId);
        if (!cand) {
          return sendJson(res, 404, { error: 'Candidate record not found' });
        }
        return sendJson(res, 200, cand);
      }

      // 2c. PATCH /api/candidates/:id/certs
      const certsMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/certs$/);
      if (req.method === 'PATCH' && certsMatch) {
        const candidateId = decodeURIComponent(certsMatch[1]);
        const body = await readJsonBody(req);
        const selectedCertIds = Array.isArray(body.selectedCertIds)
          ? body.selectedCertIds.map(String)
          : [];

        const updated = await store.transact((db) => {
          const cand = db.candidates.find((c) => c.candidateId === candidateId);
          if (!cand) {
            throw Object.assign(new Error('Candidate record not found'), { statusCode: 404 });
          }
          const validIds = new Set((cand.microCerts || []).map((m) => m.id));
          cand.selectedCertIds = selectedCertIds.filter((id) => validIds.has(id));
          return cand;
        });

        return sendJson(res, 200, updated);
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

  server.on('error', (err) => {
    if (err?.code === 'EADDRINUSE') {
      console.error(
        `[GreenSetu API] Port ${DEFAULT_PORT} is already in use. Stop the existing process on port ${DEFAULT_PORT} or set PORT=<other> before starting.`
      );
      process.exit(1);
    }
    console.error('[GreenSetu API] Server startup failed:', err?.message || err);
    process.exit(1);
  });

  server.listen(DEFAULT_PORT, () => {
    console.log(`[GreenSetu API] Listening on http://127.0.0.1:${DEFAULT_PORT}`);
  });

  const gracefulShutdown = (signal) => {
    console.log(`[GreenSetu API] Received ${signal}, shutting down cleanly...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}
