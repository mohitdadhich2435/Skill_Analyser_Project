import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createRequestHandler } from '../server.js';
import { SqliteStore } from '../services/sqliteStore.js';

function createTestHarness() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'greensetu-sqlite-'));
  const dbPath = path.join(tmpDir, 'greensetu.db');
  const store = new SqliteStore(dbPath, null);
  const handler = createRequestHandler(store);

  async function apiJson(route, { method = 'GET', token, body } = {}) {
    const payload = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const req = Readable.from(payload ? [payload] : []);
    req.method = method;
    req.url = route;
    req.headers = {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {})
    };

    let statusCode = 200;
    const chunks = [];
    const res = {
      writeHead(code) {
        statusCode = code;
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
    };

    await handler(req, res);
    const raw = Buffer.concat(chunks).toString('utf8');
    return { status: statusCode, data: raw ? JSON.parse(raw) : null };
  }

  return {
    apiJson,
    cleanup: () => {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

test('Deterministic 12-trade analyzer, 3-question verification, and persistent worker-to-employer flow', async (t) => {
  const { apiJson, cleanup } = createTestHarness();
  t.after(cleanup);

  // 1. Health, Bootstrap & Live Rajasthan Opportunities check
  const boot0 = await apiJson('/api/bootstrap');
  assert.equal(boot0.status, 200);
  assert.equal(boot0.data.ok, true);
  assert.equal(boot0.data.dbEngine, 'sqlite-wal');
  assert.equal(boot0.data.catalog.trades.length, 12);

  const health0 = await apiJson('/api/health');
  assert.equal(health0.status, 200);
  assert.equal(health0.data.ok, true);

  const opp0 = await apiJson('/api/opportunities');
  assert.equal(opp0.status, 200);
  assert.equal(opp0.data.avgPayJumpPercent, 68);
  assert.equal(opp0.data.tradesSupported, 12);

  const catalogRes = await apiJson('/api/catalog');
  assert.equal(catalogRes.status, 200);
  assert.equal(catalogRes.data.trades.length, 12);
  assert.ok(catalogRes.data.districts.includes('Jaipur'));

  // 2. Random trades (Welder in Kota, AC Tech, Plumber) + District/Exp dropdown hints
  const welder = await apiJson('/api/analyze', {
    method: 'POST',
    body: {
      transcript: 'Main welder hoon, arc welding karta hoon',
      language: 'hi-IN',
      district: 'Kota',
      experienceYears: 3
    }
  });
  assert.equal(welder.status, 201);
  assert.equal(welder.data.tradeKey, 'welder');
  assert.equal(welder.data.extracted.district, 'Kota');
  assert.match(welder.data.passportId, /^GS-2026-\d+$/);
  assert.ok(welder.data.scoreBreakdown.totalWeight > 0);

  // Persist micro-cert selection and verify hydration via GET /api/candidates/:id
  const certPatch = await apiJson(`/api/candidates/${welder.data.candidateId}/certs`, {
    method: 'PATCH',
    body: { selectedCertIds: [welder.data.microCerts[0].id] }
  });
  assert.equal(certPatch.status, 200);
  assert.deepEqual(certPatch.data.selectedCertIds, [welder.data.microCerts[0].id]);

  const hydrated = await apiJson(`/api/candidates/${welder.data.candidateId}`);
  assert.equal(hydrated.status, 200);
  assert.deepEqual(hydrated.data.selectedCertIds, [welder.data.microCerts[0].id]);

  const acTech = await apiJson('/api/analyze', {
    method: 'POST',
    body: { transcript: 'Fridge aur AC repair karta hoon, gas charging aati hai', language: 'hinglish' }
  });
  assert.equal(acTech.status, 201);
  assert.equal(acTech.data.tradeKey, 'ac_technician');

  const plumber = await apiJson('/api/analyze', {
    method: 'POST',
    body: { transcript: 'Plumber ka kaam aata hai, UPVC pipe fitting', language: 'hinglish' }
  });
  assert.equal(plumber.status, 201);
  assert.equal(plumber.data.tradeKey, 'plumber');

  // 3. 3-Question Spoken Verification upgrades readiness by +10% & Level 1 Verified
  const qs = await apiJson(`/api/verify/${welder.data.tradeKey}`);
  assert.equal(qs.status, 200);
  assert.equal(qs.data.questions.length, 3);

  const verifyPass = await apiJson(`/api/candidates/${welder.data.candidateId}/verify`, {
    method: 'POST',
    body: { answers: { q1: 'a', q2: 'a', q3: 'a' } }
  });
  assert.equal(verifyPass.status, 200);
  assert.equal(verifyPass.data.passed, true);
  assert.equal(verifyPass.data.verificationLevel, 'Level 1 Verified');
  assert.equal(verifyPass.data.readinessScore, Math.min(98, welder.data.baseReadiness + 10));

  // 4. Worker applies -> Employer sees candidate -> Employer Shortlists -> Worker sees updated status
  const applyRes = await apiJson('/api/applications', {
    method: 'POST',
    body: {
      candidateId: welder.data.candidateId,
      passportId: welder.data.passportId,
      candidateName: 'Ramesh Choudhary',
      phone: '9829012345',
      jobId: welder.data.matchedJobs[0].id,
      company: welder.data.matchedJobs[0].company,
      role: welder.data.matchedJobs[0].title,
      salary: welder.data.matchedJobs[0].salary,
      readiness: verifyPass.data.readinessScore,
      verified: true,
      verificationLevel: 'Level 1 Verified'
    }
  });
  assert.equal(applyRes.status, 201);
  const appId = applyRes.data.application.id;

  const employerList = await apiJson('/api/employer/applications?verifiedOnly=true');
  assert.equal(employerList.status, 200);
  assert.equal(employerList.data.applications.length, 1);
  assert.equal(employerList.data.applications[0].candidateName, 'Ramesh Choudhary');

  const shortlistRes = await apiJson(`/api/applications/${appId}`, {
    method: 'PATCH',
    body: { status: 'Shortlisted' }
  });
  assert.equal(shortlistRes.status, 200);
  assert.equal(shortlistRes.data.application.status, 'Shortlisted');

  const workerCheck = await apiJson(`/api/applications/by-candidate/${welder.data.candidateId}`);
  assert.equal(workerCheck.status, 200);
  assert.equal(workerCheck.data.applications[0].status, 'Shortlisted');

  const health1 = await apiJson('/api/health');
  assert.equal(health1.data.candidatesCount, 3);
  assert.equal(health1.data.applicationsCount, 1);

  // 5. User Sign Up + Login builds Radar Chart dynamically from user capability & knowledge
  const beginnerReg = await apiJson('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Kishan Lal',
      phoneOrEmail: '9829099887',
      password: 'mypassword',
      tradeKey: 'electrician',
      district: 'Jaipur',
      experienceYears: 0,
      knowledgeLevel: 'beginner',
      knownSkills: ['AC House Wiring']
    }
  });
  assert.equal(beginnerReg.status, 201);
  assert.ok(beginnerReg.data.token);
  const beginnerScore = beginnerReg.data.profile.readinessScore;

  // Demo Advanced login (Rajesh: 4 yrs advanced electrician) should have significantly higher radar & readiness
  const advancedLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    body: { demoUserId: 'user-demo-rajesh' }
  });
  assert.equal(advancedLogin.status, 200);
  assert.ok(advancedLogin.data.profile.readinessScore > beginnerScore);
  assert.ok(advancedLogin.data.profile.radarData[0].current > beginnerReg.data.profile.radarData[0].current);

  const historyRes = await apiJson('/api/auth/history', {
    token: beginnerReg.data.token
  });
  assert.equal(historyRes.status, 200);
  assert.equal(historyRes.data.candidates.length, 1);
  assert.equal(historyRes.data.user.name, 'Kishan Lal');
});
