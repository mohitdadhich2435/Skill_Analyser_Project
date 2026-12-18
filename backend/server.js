import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extractTradeEntities } from './services/nlpExtractor.js';
import { scoreCandidateDeterministically } from './services/skillScorer.js';
import { hashPassword, signUserToken, verifyPassword, verifyUserToken } from './services/authHelper.js';
import { SqliteStore } from './services/sqliteStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PORT = Number(process.env.PORT || 5000);
const CATALOG_PATH = path.resolve(__dirname, 'data/nsqfCatalog.json');
const QUESTIONS_PATH = path.resolve(__dirname, 'data/tradeQuestions.json');
const DEFAULT_DB_PATH = path.resolve(__dirname, 'data/greensetu.db');
const LEGACY_JSON_PATH = path.resolve(__dirname, 'data/store.json');
const FRONTEND_DIST_DIR = path.resolve(__dirname, '../frontend/dist');

const nsqfCatalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
const tradeQuestions = JSON.parse(fs.readFileSync(QUESTIONS_PATH, 'utf8'));
const VALID_TRADE_KEYS = Object.keys(nsqfCatalog);

// Precompute static catalog response once in RAM for zero-overhead reads
const CACHED_CATALOG_PAYLOAD = {
  districts: ['Jaipur', 'Jodhpur', 'Kota', 'Bhiwadi', 'Udaipur'],
  trades: VALID_TRADE_KEYS.map((key) => {
    const item = nsqfCatalog[key];
    return {
      tradeKey: item.tradeKey,
      tradeLabel: item.tradeLabel,
      matchedRole: item.matchedRole,
      scgjCode: item.scgjCode,
      projectedSalary: item.projectedSalary,
      requiredSkills: item.requiredSkills.map((s) => s.name)
    };
  })
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon'
};

function sanitizeUser(u) {
  if (!u) return null;
  const copy = { ...u };
  delete copy.passwordHash;
  return copy;
}

function sendJson(req, res, status, payload) {
  const jsonStr = JSON.stringify(payload);
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const baseHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Cache-Control': 'no-store'
  };

  if (jsonStr.length > 1024 && acceptEncoding.includes('gzip')) {
    const compressed = zlib.gzipSync(jsonStr);
    res.writeHead(status, { ...baseHeaders, 'Content-Encoding': 'gzip' });
    res.end(compressed);
    return;
  }

  res.writeHead(status, baseHeaders);
  res.end(jsonStr);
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
  const isImmutable = pathname.startsWith('/assets/');
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': isImmutable ? 'public, max-age=31536000, immutable' : 'no-cache'
  });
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

function buildCapabilityProfileForUser(store, user, customTranscript = false) {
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
  const candidateId = `cand-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const passportId = store.nextPassportId();

  return store.insertCandidate({
    candidateId,
    passportId,
    userId: user.userId,
    workerName: user.name,
    workerPhone: user.phoneOrEmail,
    selectedCertIds: [],
    ...scored,
    createdAt: new Date().toISOString()
  });
}

function buildOpportunitiesPayload(store) {
  const counts = store.getCounts();
  return {
    avgPayJumpPercent: 68,
    openGreenRoles: 6950 + counts.applicationsCount,
    tradesSupported: VALID_TRADE_KEYS.length,
    candidatesAnalyzed: counts.candidatesCount,
    verifiedWorkers: counts.verifiedWorkers,
    applicationsCount: counts.applicationsCount,
    topDistricts: [
      { name: 'Jaipur', openRoles: 1850, focus: 'Solar PV & EV' },
      { name: 'Jodhpur', openRoles: 1620, focus: 'Solar Parks & Smart Grid' },
      { name: 'Bhiwadi', openRoles: 1410, focus: 'EV Fleet & Structure' },
      { name: 'Kota', openRoles: 1180, focus: 'Green HVAC & Solar' },
      { name: 'Udaipur', openRoles: 890, focus: 'PM-KUSUM & Plumbing' }
    ]
  };
}

export function createRequestHandler(store) {
  function getAuthenticatedUser(req) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) return null;
    const decoded = verifyUserToken(auth.slice(7).trim());
    if (!decoded?.userId) return null;
    return store.getUserById(decoded.userId);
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
        console.log(`[GreenSetu SQLite] ${req.method} ${pathname} -> ${res.statusCode} (${elapsed}ms)`);
      });
    }

    try {
      if (req.method === 'GET' && !pathname.startsWith('/api')) {
        const served = await tryServeFrontendAsset(pathname, res);
        if (served) return;
      }

      // 0. Batched single-roundtrip bootstrap endpoint
      if (req.method === 'GET' && pathname === '/api/bootstrap') {
        const counts = store.getCounts();
        const user = getAuthenticatedUser(req);
        const candidateIdParam = url.searchParams.get('candidateId');
        let activeProfile = null;

        if (user) {
          activeProfile = store.getLatestCandidateByUser(user.userId);
        } else if (candidateIdParam) {
          activeProfile = store.getCandidateById(candidateIdParam);
        }

        return sendJson(req, res, 200, {
          ok: true,
          dbEngine: 'sqlite-wal',
          health: { ok: true, ...counts },
          opportunities: buildOpportunitiesPayload(store),
          catalog: CACHED_CATALOG_PAYLOAD,
          demoUsers: store.listDemoUsers().map(sanitizeUser),
          user: sanitizeUser(user),
          profile: activeProfile
        });
      }

      // 1. GET /api/health
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(req, res, 200, {
          ok: true,
          dbEngine: 'sqlite-wal',
          ...store.getCounts()
        });
      }

      // 1b. GET /api/catalog
      if (req.method === 'GET' && pathname === '/api/catalog') {
        return sendJson(req, res, 200, CACHED_CATALOG_PAYLOAD);
      }

      // 1c. GET /api/opportunities
      if (req.method === 'GET' && pathname === '/api/opportunities') {
        return sendJson(req, res, 200, buildOpportunitiesPayload(store));
      }

      // === AUTHENTICATION ENDPOINTS ===
      if (req.method === 'GET' && pathname === '/api/auth/demo-users') {
        return sendJson(req, res, 200, {
          users: store.listDemoUsers().map(sanitizeUser)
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
          return sendJson(req, res, 400, {
            error: 'Name, phone/email, and password (min 4 chars) are required'
          });
        }

        if (store.getUserByPhone(phoneOrEmail)) {
          return sendJson(req, res, 409, {
            error: 'Account with this phone or email already exists'
          });
        }

        const newUser = store.createUser({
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
        });

        const initialProfile = buildCapabilityProfileForUser(store, newUser, false);
        const token = signUserToken({ userId: newUser.userId });
        return sendJson(req, res, 201, {
          token,
          user: sanitizeUser(newUser),
          profile: initialProfile
        });
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const user = body.demoUserId
          ? store.getUserById(body.demoUserId)
          : store.getUserByPhone(String(body.phoneOrEmail || '').trim());

        if (!user) {
          return sendJson(req, res, 401, { error: 'User account not found' });
        }
        if (!body.demoUserId && !verifyPassword(body.password, user.passwordHash)) {
          return sendJson(req, res, 401, { error: 'Incorrect password' });
        }

        let profile = store.getLatestCandidateByUser(user.userId);
        if (!profile) {
          profile = buildCapabilityProfileForUser(store, user, false);
        }

        const token = signUserToken({ userId: user.userId });
        return sendJson(req, res, 200, {
          token,
          user: sanitizeUser(user),
          profile
        });
      }

      if (req.method === 'GET' && pathname === '/api/auth/me') {
        const user = getAuthenticatedUser(req);
        if (!user) {
          return sendJson(req, res, 401, { error: 'Not authenticated' });
        }
        const profile = store.getLatestCandidateByUser(user.userId);
        return sendJson(req, res, 200, { user: sanitizeUser(user), profile });
      }

      if (req.method === 'GET' && pathname === '/api/auth/history') {
        const user = getAuthenticatedUser(req);
        if (!user) {
          return sendJson(req, res, 401, { error: 'Not authenticated' });
        }
        const candidates = store.listCandidatesByUser(user.userId);
        const applications = store.listApplicationsForUser(user);
        return sendJson(req, res, 200, { user: sanitizeUser(user), candidates, applications });
      }

      if (req.method === 'PATCH' && pathname === '/api/auth/capabilities') {
        const user = getAuthenticatedUser(req);
        if (!user) {
          return sendJson(req, res, 401, { error: 'Please sign in to save your capabilities' });
        }
        const body = await readJsonBody(req);
        if (body.tradeKey && VALID_TRADE_KEYS.includes(body.tradeKey)) user.tradeKey = body.tradeKey;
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

        store.updateUserCapabilities(user);
        const newProfile = buildCapabilityProfileForUser(store, user, false);
        return sendJson(req, res, 200, { user: sanitizeUser(user), profile: newProfile });
      }

      // 2. POST /api/analyze
      if (req.method === 'POST' && pathname === '/api/analyze') {
        const body = await readJsonBody(req);
        const transcript = String(body.transcript || '').trim();
        if (!transcript) {
          return sendJson(req, res, 400, { error: 'Please speak or type your trade experience' });
        }

        const signedInUser = getAuthenticatedUser(req);
        const hints = {
          district: body.district ? String(body.district).trim() : signedInUser?.district,
          experienceYears:
            body.experienceYears !== undefined && body.experienceYears !== ''
              ? Number(body.experienceYears)
              : signedInUser?.experienceYears
        };
        const extracted = await extractTradeEntities(transcript, VALID_TRADE_KEYS, hints);
        const scored = scoreCandidateDeterministically(extracted, nsqfCatalog, signedInUser);

        const record = store.insertCandidate({
          candidateId: `cand-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          passportId: store.nextPassportId(),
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
        });

        return sendJson(req, res, 201, record);
      }

      // 2b. GET /api/candidates/:id
      if (req.method === 'GET' && pathname.match(/^\/api\/candidates\/[^/]+$/)) {
        const candidateId = decodeURIComponent(pathname.replace('/api/candidates/', ''));
        const cand = store.getCandidateById(candidateId);
        if (!cand) {
          return sendJson(req, res, 404, { error: 'Candidate record not found' });
        }
        return sendJson(req, res, 200, cand);
      }

      // 2c. PATCH /api/candidates/:id/certs
      const certsMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/certs$/);
      if (req.method === 'PATCH' && certsMatch) {
        const candidateId = decodeURIComponent(certsMatch[1]);
        const body = await readJsonBody(req);
        const selectedCertIds = Array.isArray(body.selectedCertIds)
          ? body.selectedCertIds.map(String)
          : [];

        const cand = store.getCandidateById(candidateId);
        if (!cand) {
          return sendJson(req, res, 404, { error: 'Candidate record not found' });
        }
        const validIds = new Set((cand.microCerts || []).map((m) => m.id));
        cand.selectedCertIds = selectedCertIds.filter((id) => validIds.has(id));
        store.updateCandidate(cand);
        return sendJson(req, res, 200, cand);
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
        return sendJson(req, res, 200, { tradeKey, questions: sanitized });
      }

      // 4. POST /api/candidates/:id/verify
      const verifyMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/verify$/);
      if (req.method === 'POST' && verifyMatch) {
        const candidateId = decodeURIComponent(verifyMatch[1]);
        const body = await readJsonBody(req);
        const answers = body.answers || {};

        const cand = store.getCandidateById(candidateId);
        if (!cand) {
          return sendJson(req, res, 404, { error: 'Candidate record not found' });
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
          store.markCandidateVerified(candidateId, cand);
        }

        return sendJson(req, res, 200, {
          passed,
          correctCount,
          totalQuestions: qList.length,
          verificationLevel: cand.verificationLevel,
          verificationBonus: cand.verificationBonus,
          readinessScore: cand.readinessScore
        });
      }

      // 5. POST /api/applications
      if (req.method === 'POST' && pathname === '/api/applications') {
        const body = await readJsonBody(req);
        const candidateName = String(body.candidateName || '').trim();
        const phone = String(body.phone || '').trim();
        if (!candidateName || !phone || !body.jobId) {
          return sendJson(req, res, 400, { error: 'candidateName, phone, and jobId are required' });
        }

        const cand = body.candidateId ? store.getCandidateById(body.candidateId) : null;
        const application = store.insertOrGetApplication({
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
        });

        return sendJson(req, res, 201, { application });
      }

      // 6a. GET /api/applications/by-candidate/:candidateId
      if (req.method === 'GET' && pathname.startsWith('/api/applications/by-candidate/')) {
        const candidateId = decodeURIComponent(
          pathname.replace('/api/applications/by-candidate/', '')
        );
        return sendJson(req, res, 200, {
          applications: store.listApplicationsByCandidate(candidateId)
        });
      }

      // 6b. GET /api/employer/applications
      if (req.method === 'GET' && pathname === '/api/employer/applications') {
        const verifiedOnly = url.searchParams.get('verifiedOnly') === 'true';
        return sendJson(req, res, 200, {
          applications: store.listEmployerApplications(verifiedOnly)
        });
      }

      // 6c. PATCH /api/applications/:id
      if (req.method === 'PATCH' && pathname.startsWith('/api/applications/')) {
        const appId = decodeURIComponent(pathname.replace('/api/applications/', ''));
        const body = await readJsonBody(req);
        if (!['Applied', 'Shortlisted', 'Interview Scheduled'].includes(body.status)) {
          return sendJson(req, res, 400, { error: 'Invalid status value' });
        }

        const updated = store.updateApplicationStatus(appId, body.status);
        if (!updated) {
          return sendJson(req, res, 404, { error: 'Application not found' });
        }
        return sendJson(req, res, 200, { application: updated });
      }

      return sendJson(req, res, 404, { error: `Not found: ${req.method} ${pathname}` });
    } catch (err) {
      return sendJson(req, res, err?.statusCode || 500, {
        error: err?.message || 'Internal Server Error'
      });
    }
  };
}

export function createAppServer(dbPath = DEFAULT_DB_PATH, legacyJsonPath = LEGACY_JSON_PATH) {
  const store = new SqliteStore(dbPath, legacyJsonPath);
  const handler = createRequestHandler(store);
  return { server: http.createServer(handler), store };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { server, store } = createAppServer();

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
    console.log(`[GreenSetu SQLite] Listening on http://127.0.0.1:${DEFAULT_PORT} (WAL mode)`);
  });

  const gracefulShutdown = (signal) => {
    console.log(`[GreenSetu SQLite] Received ${signal}, shutting down cleanly...`);
    server.close(() => {
      store.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}
