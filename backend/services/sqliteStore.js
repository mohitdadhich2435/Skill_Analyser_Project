import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './authHelper.js';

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
      knownSkills: [
        'AC House Wiring',
        'Multimeter Diagnostics',
        'Circuit Safety & PPE',
        'DC-to-AC String Inverters'
      ],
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

function hydrateUserRow(row) {
  if (!row) return null;
  return {
    userId: row.userId,
    name: row.name,
    phoneOrEmail: row.phoneOrEmail,
    passwordHash: row.passwordHash,
    tradeKey: row.tradeKey,
    district: row.district,
    experienceYears: row.experienceYears,
    knowledgeLevel: row.knowledgeLevel,
    knownSkills: JSON.parse(row.knownSkillsJson || '[]'),
    createdAt: row.createdAt
  };
}

function hydrateApplicationRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    candidateId: row.candidateId,
    passportId: row.passportId,
    candidateName: row.candidateName,
    phone: row.phone,
    tradeKey: row.tradeKey,
    tradeLabel: row.tradeLabel,
    district: row.district,
    jobId: row.jobId,
    company: row.company,
    role: row.role,
    salary: row.salary,
    readiness: row.readiness,
    verified: Boolean(row.verified),
    verificationLevel: row.verificationLevel,
    status: row.status,
    appliedAt: row.appliedAt
  };
}

export class SqliteStore {
  constructor(dbPath, legacyJsonPath = null) {
    this.dbPath = dbPath;
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new DatabaseSync(dbPath);
    // High-performance SQLite settings for fast concurrent reads & durable writes
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA temp_store = MEMORY;
      PRAGMA cache_size = -8000;

      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        userId TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        phoneOrEmail TEXT UNIQUE NOT NULL,
        passwordHash TEXT NOT NULL,
        tradeKey TEXT NOT NULL,
        district TEXT NOT NULL,
        experienceYears INTEGER NOT NULL,
        knowledgeLevel TEXT NOT NULL,
        knownSkillsJson TEXT NOT NULL,
        createdAt TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS candidates (
        candidateId TEXT PRIMARY KEY,
        passportId TEXT UNIQUE NOT NULL,
        userId TEXT,
        tradeKey TEXT NOT NULL,
        verificationLevel TEXT NOT NULL,
        readinessScore INTEGER NOT NULL,
        createdAt TEXT NOT NULL,
        payloadJson TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_candidates_user ON candidates(userId, createdAt DESC);
      CREATE INDEX IF NOT EXISTS idx_candidates_created ON candidates(createdAt DESC);

      CREATE TABLE IF NOT EXISTS applications (
        id TEXT PRIMARY KEY,
        candidateId TEXT NOT NULL,
        passportId TEXT NOT NULL,
        candidateName TEXT NOT NULL,
        phone TEXT NOT NULL,
        tradeKey TEXT NOT NULL,
        tradeLabel TEXT NOT NULL,
        district TEXT NOT NULL,
        jobId TEXT NOT NULL,
        company TEXT NOT NULL,
        role TEXT NOT NULL,
        salary TEXT NOT NULL,
        readiness INTEGER NOT NULL,
        verified INTEGER NOT NULL,
        verificationLevel TEXT NOT NULL,
        status TEXT NOT NULL,
        appliedAt TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_apps_candidate ON applications(candidateId, appliedAt DESC);
      CREATE INDEX IF NOT EXISTS idx_apps_verified ON applications(verified, appliedAt DESC);
    `);

    this.prepareStatements();
    this.seedOrMigrate(legacyJsonPath);
  }

  prepareStatements() {
    this.stmts = {
      getMeta: this.db.prepare('SELECT value FROM meta WHERE key = ?'),
      setMeta: this.db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)'),

      countUsers: this.db.prepare('SELECT COUNT(*) AS cnt FROM users'),
      countCandidates: this.db.prepare('SELECT COUNT(*) AS cnt FROM candidates'),
      countVerifiedCandidates: this.db.prepare(
        "SELECT COUNT(*) AS cnt FROM candidates WHERE verificationLevel = 'Level 1 Verified'"
      ),
      countApplications: this.db.prepare('SELECT COUNT(*) AS cnt FROM applications'),

      listDemoUsers: this.db.prepare('SELECT * FROM users ORDER BY createdAt ASC LIMIT 4'),
      getUserById: this.db.prepare('SELECT * FROM users WHERE userId = ?'),
      getUserByPhone: this.db.prepare('SELECT * FROM users WHERE lower(phoneOrEmail) = lower(?)'),
      insertUser: this.db.prepare(`
        INSERT INTO users (userId, name, phoneOrEmail, passwordHash, tradeKey, district, experienceYears, knowledgeLevel, knownSkillsJson, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      updateUserCaps: this.db.prepare(`
        UPDATE users SET tradeKey = ?, district = ?, experienceYears = ?, knowledgeLevel = ?, knownSkillsJson = ?
        WHERE userId = ?
      `),

      insertCandidate: this.db.prepare(`
        INSERT INTO candidates (candidateId, passportId, userId, tradeKey, verificationLevel, readinessScore, createdAt, payloadJson)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `),
      getCandidateById: this.db.prepare('SELECT payloadJson FROM candidates WHERE candidateId = ?'),
      getLatestCandidateByUser: this.db.prepare(
        'SELECT payloadJson FROM candidates WHERE userId = ? ORDER BY createdAt DESC LIMIT 1'
      ),
      listCandidatesByUser: this.db.prepare(
        'SELECT payloadJson FROM candidates WHERE userId = ? ORDER BY createdAt DESC'
      ),
      updateCandidatePayload: this.db.prepare(`
        UPDATE candidates SET verificationLevel = ?, readinessScore = ?, payloadJson = ?
        WHERE candidateId = ?
      `),

      findDuplicateApp: this.db.prepare(
        'SELECT * FROM applications WHERE candidateId = ? AND jobId = ? LIMIT 1'
      ),
      insertApplication: this.db.prepare(`
        INSERT INTO applications (id, candidateId, passportId, candidateName, phone, tradeKey, tradeLabel, district, jobId, company, role, salary, readiness, verified, verificationLevel, status, appliedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      getApplicationById: this.db.prepare('SELECT * FROM applications WHERE id = ?'),
      listAppsByCandidate: this.db.prepare(
        'SELECT * FROM applications WHERE candidateId = ? ORDER BY appliedAt DESC'
      ),
      listAllApps: this.db.prepare('SELECT * FROM applications ORDER BY appliedAt DESC'),
      listVerifiedApps: this.db.prepare(
        'SELECT * FROM applications WHERE verified = 1 ORDER BY appliedAt DESC'
      ),
      listAppsForUserHistory: this.db.prepare(
        'SELECT * FROM applications WHERE lower(phone) = lower(?) OR lower(candidateName) = lower(?) ORDER BY appliedAt DESC'
      ),
      updateAppStatus: this.db.prepare('UPDATE applications SET status = ? WHERE id = ?'),
      syncAppVerification: this.db.prepare(`
        UPDATE applications SET verified = 1, verificationLevel = 'Level 1 Verified', readiness = MIN(98, readiness + 10)
        WHERE candidateId = ?
      `)
    };
  }

  seedOrMigrate(legacyJsonPath) {
    const userCount = this.stmts.countUsers.get().cnt;
    const candCount = this.stmts.countCandidates.get().cnt;

    if (userCount === 0 && candCount === 0 && legacyJsonPath && fs.existsSync(legacyJsonPath)) {
      try {
        const legacy = JSON.parse(fs.readFileSync(legacyJsonPath, 'utf8'));
        this.db.exec('BEGIN');
        this.stmts.setMeta.run('nextPassportSeq', String(legacy.nextPassportSeq || 1041));

        for (const u of legacy.users || buildSeedUsers()) {
          this.stmts.insertUser.run(
            u.userId,
            u.name,
            u.phoneOrEmail,
            u.passwordHash,
            u.tradeKey || 'electrician',
            u.district || 'Jaipur',
            Number(u.experienceYears ?? 2),
            u.knowledgeLevel || 'intermediate',
            JSON.stringify(u.knownSkills || []),
            u.createdAt || new Date().toISOString()
          );
        }

        for (const c of legacy.candidates || []) {
          this.stmts.insertCandidate.run(
            c.candidateId,
            c.passportId,
            c.userId || null,
            c.tradeKey || 'electrician',
            c.verificationLevel || 'Self-Reported',
            Number(c.readinessScore || 60),
            c.createdAt || new Date().toISOString(),
            JSON.stringify(c)
          );
        }

        for (const a of legacy.applications || []) {
          this.stmts.insertApplication.run(
            a.id,
            a.candidateId || 'walkin',
            a.passportId || 'GS-2026-1000',
            a.candidateName,
            a.phone,
            a.tradeKey || 'electrician',
            a.tradeLabel || 'Skilled Trade',
            a.district || 'Jaipur',
            a.jobId,
            a.company || 'Green Employer',
            a.role || 'Green-Tech Technician',
            a.salary || '',
            Number(a.readiness || 70),
            a.verified ? 1 : 0,
            a.verificationLevel || 'Self-Reported',
            a.status || 'Applied',
            a.appliedAt || new Date().toISOString()
          );
        }
        this.db.exec('COMMIT');
        return;
      } catch {
        this.db.exec('ROLLBACK');
      }
    }

    if (!this.stmts.getMeta.get('nextPassportSeq')) {
      this.stmts.setMeta.run('nextPassportSeq', '1041');
    }

    if (this.stmts.countUsers.get().cnt === 0) {
      for (const u of buildSeedUsers()) {
        this.stmts.insertUser.run(
          u.userId,
          u.name,
          u.phoneOrEmail,
          u.passwordHash,
          u.tradeKey,
          u.district,
          u.experienceYears,
          u.knowledgeLevel,
          JSON.stringify(u.knownSkills),
          u.createdAt
        );
      }
    }
  }

  nextPassportId() {
    const row = this.stmts.getMeta.get('nextPassportSeq');
    const nextSeq = Number(row?.value || 1041) + 1;
    this.stmts.setMeta.run('nextPassportSeq', String(nextSeq));
    return `GS-2026-${nextSeq}`;
  }

  getCounts() {
    return {
      usersCount: this.stmts.countUsers.get().cnt,
      candidatesCount: this.stmts.countCandidates.get().cnt,
      verifiedWorkers: this.stmts.countVerifiedCandidates.get().cnt,
      applicationsCount: this.stmts.countApplications.get().cnt
    };
  }

  listDemoUsers() {
    return this.stmts.listDemoUsers.all().map(hydrateUserRow);
  }

  getUserById(userId) {
    return hydrateUserRow(this.stmts.getUserById.get(userId));
  }

  getUserByPhone(phoneOrEmail) {
    return hydrateUserRow(this.stmts.getUserByPhone.get(phoneOrEmail));
  }

  createUser(user) {
    this.stmts.insertUser.run(
      user.userId,
      user.name,
      user.phoneOrEmail,
      user.passwordHash,
      user.tradeKey,
      user.district,
      user.experienceYears,
      user.knowledgeLevel,
      JSON.stringify(user.knownSkills || []),
      user.createdAt
    );
    return user;
  }

  updateUserCapabilities(user) {
    this.stmts.updateUserCaps.run(
      user.tradeKey,
      user.district,
      user.experienceYears,
      user.knowledgeLevel,
      JSON.stringify(user.knownSkills || []),
      user.userId
    );
    return user;
  }

  insertCandidate(record) {
    this.stmts.insertCandidate.run(
      record.candidateId,
      record.passportId,
      record.userId || null,
      record.tradeKey,
      record.verificationLevel,
      record.readinessScore,
      record.createdAt,
      JSON.stringify(record)
    );
    return record;
  }

  getCandidateById(candidateId) {
    const row = this.stmts.getCandidateById.get(candidateId);
    return row ? JSON.parse(row.payloadJson) : null;
  }

  getLatestCandidateByUser(userId) {
    const row = this.stmts.getLatestCandidateByUser.get(userId);
    return row ? JSON.parse(row.payloadJson) : null;
  }

  listCandidatesByUser(userId) {
    return this.stmts.listCandidatesByUser.all(userId).map((r) => JSON.parse(r.payloadJson));
  }

  updateCandidate(record) {
    this.stmts.updateCandidatePayload.run(
      record.verificationLevel,
      record.readinessScore,
      JSON.stringify(record),
      record.candidateId
    );
    return record;
  }

  markCandidateVerified(candidateId, updatedCandidate) {
    this.db.exec('BEGIN');
    try {
      this.updateCandidate(updatedCandidate);
      this.stmts.syncAppVerification.run(candidateId);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  insertOrGetApplication(app) {
    const existing = this.stmts.findDuplicateApp.get(app.candidateId, app.jobId);
    if (existing) return hydrateApplicationRow(existing);

    this.stmts.insertApplication.run(
      app.id,
      app.candidateId,
      app.passportId,
      app.candidateName,
      app.phone,
      app.tradeKey,
      app.tradeLabel,
      app.district,
      app.jobId,
      app.company,
      app.role,
      app.salary,
      app.readiness,
      app.verified ? 1 : 0,
      app.verificationLevel,
      app.status,
      app.appliedAt
    );
    return app;
  }

  listApplicationsByCandidate(candidateId) {
    return this.stmts.listAppsByCandidate.all(candidateId).map(hydrateApplicationRow);
  }

  listApplicationsForUser(user) {
    const userCands = this.listCandidatesByUser(user.userId);
    const candIds = new Set(userCands.map((c) => c.candidateId));
    const map = new Map();

    for (const cId of candIds) {
      for (const app of this.listApplicationsByCandidate(cId)) {
        map.set(app.id, app);
      }
    }
    for (const row of this.stmts.listAppsForUserHistory.all(user.phoneOrEmail, user.name)) {
      const app = hydrateApplicationRow(row);
      map.set(app.id, app);
    }

    return Array.from(map.values()).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt));
  }

  listEmployerApplications(verifiedOnly = false) {
    const rows = verifiedOnly
      ? this.stmts.listVerifiedApps.all()
      : this.stmts.listAllApps.all();
    return rows.map(hydrateApplicationRow);
  }

  updateApplicationStatus(appId, status) {
    const existing = this.stmts.getApplicationById.get(appId);
    if (!existing) return null;
    this.stmts.updateAppStatus.run(status, appId);
    return hydrateApplicationRow(this.stmts.getApplicationById.get(appId));
  }

  close() {
    this.db.close();
  }
}
