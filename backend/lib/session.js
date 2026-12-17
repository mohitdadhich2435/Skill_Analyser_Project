import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import Session from "../models/session.js";
import User from "../models/user.js";

const ACCESS_COOKIE = "skillgap_access";
const REFRESH_COOKIE = "skillgap_refresh";
const CSRF_COOKIE = "skillgap_csrf";
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;

function getSecret
(name) {
  const secret = process.env[name];
  if (!secret || secret.length < 32) {
    throw new Error(`${name} must be configured with at least 32 characters`);
  }
  return secret;
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function equalHash(left, right) {
  if (typeof left !== "string" || typeof right !== "string") {
    return false;
  }
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function cookieOptions(path, maxAge) {
  const secure = process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "true";
  return `Path=${path}; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

function getCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return undefined;

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    return part.slice(separator + 1).trim();
  }

  return undefined;
}

function signAccessToken(userId, sessionId) {
  return jwt.sign(
    { sid: String(sessionId), typ: "access" },
    getSecret("JWT_ACCESS_SECRET"),
    { subject: String(userId), expiresIn: ACCESS_TTL_SECONDS, algorithm: "HS256" },
  );
}

function signRefreshToken(userId, sessionId) {
  return jwt.sign(
    { sid: String(sessionId), typ: "refresh" },
    getSecret("JWT_REFRESH_SECRET"),
    { subject: String(userId), expiresIn: REFRESH_TTL_SECONDS, algorithm: "HS256" },
  );
}

function verifyJwt(token, secret) {
  try {
    return jwt.verify(token, secret, { algorithms: ["HS256"] });
  } catch {
    return null;
  }
}

export function validateJwtSecrets() {
  const accessSecret = getSecret("JWT_ACCESS_SECRET");
  const refreshSecret = getSecret("JWT_REFRESH_SECRET");
  if (accessSecret === refreshSecret) {
    throw new Error("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different");
  }
}

export async function createSession(userId) {
  const csrfToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000);
  const placeholderHash = hashToken(randomBytes(32).toString("base64url"));
  const session = await Session.create({
    userId,
    refreshTokenHash: placeholderHash,
    csrfTokenHash: hashToken(csrfToken),
    expiresAt,
  });

  try {
    const refreshToken = signRefreshToken(userId, session._id);
    const accessToken = signAccessToken(userId, session._id);
    session.refreshTokenHash = hashToken(refreshToken);
    await session.save();
    return { accessToken, refreshToken, csrfToken };
  } catch (error) {
    await session.deleteOne();
    throw error;
  }
}

export function setAuthCookies(res, tokens) {
  res.append(
    "Set-Cookie",
    `${ACCESS_COOKIE}=${tokens.accessToken}; HttpOnly; ${cookieOptions("/", ACCESS_TTL_SECONDS)}`,
  );
  res.append(
    "Set-Cookie",
    `${REFRESH_COOKIE}=${tokens.refreshToken}; HttpOnly; ${cookieOptions("/api/auth", REFRESH_TTL_SECONDS)}`,
  );
  res.append(
    "Set-Cookie",
    `${CSRF_COOKIE}=${tokens.csrfToken}; ${cookieOptions("/", REFRESH_TTL_SECONDS)}`,
  );
}

export function clearAuthCookies(res) {
  res.append("Set-Cookie", `${ACCESS_COOKIE}=; HttpOnly; ${cookieOptions("/", 0)}`);
  res.append("Set-Cookie", `${REFRESH_COOKIE}=; HttpOnly; ${cookieOptions("/api/auth", 0)}`);
  res.append("Set-Cookie", `${CSRF_COOKIE}=; ${cookieOptions("/", 0)}`);
}

function clearAccessCookie(res) {
  res.append("Set-Cookie", `${ACCESS_COOKIE}=; HttpOnly; ${cookieOptions("/", 0)}`);
}

export async function requireAuth(req, res, next) {
  const token = getCookie(req, ACCESS_COOKIE);
  if (!token) return res.status(401).json({ error: "Authentication required" });

  let claims;
  try {
    claims = jwt.verify(token, getSecret("JWT_ACCESS_SECRET"), { algorithms: ["HS256"] });
  } catch (error) {
    if (error?.name === "TokenExpiredError") clearAccessCookie(res);
    else clearAuthCookies(res);
    if (error?.name !== "TokenExpiredError" && error?.name !== "JsonWebTokenError" && error?.name !== "NotBeforeError") {
      return next(error);
    }
    return res.status(401).json({ error: "Authentication required" });
  }
  if (!claims || claims.typ !== "access" || !claims.sid || !claims.sub) {
    clearAuthCookies(res);
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const session = await Session.findOne({
      _id: claims.sid,
      userId: claims.sub,
      expiresAt: { $gt: new Date() },
    });
    if (!session) {
      clearAuthCookies(res);
      return res.status(401).json({ error: "Authentication required" });
    }

    const user = await User.findOne({ _id: claims.sub, status: "active" }).select(
      "name email role education experienceYears careerInterests preferredLocation preferredLanguage profileConfirmed skills individualProfile",
    );
    if (!user) {
      await session.deleteOne();
      clearAuthCookies(res);
      return res.status(401).json({ error: "Authentication required" });
    }

    req.authSession = session;
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireCsrf(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

  const cookieToken = getCookie(req, CSRF_COOKIE);
  const headerToken = req.get("X-CSRF-Token");
  if (!cookieToken || !headerToken || cookieToken.length !== headerToken.length) {
    return res.status(403).json({ error: "CSRF token is missing or invalid" });
  }

  if (
    !equalHash(cookieToken, headerToken) ||
    !equalHash(hashToken(headerToken), req.authSession.csrfTokenHash)
  ) {
    return res.status(403).json({ error: "CSRF token is missing or invalid" });
  }
  next();
}

export async function rotateRefreshSession(req) {
  const token = getCookie(req, REFRESH_COOKIE);
  if (!token) return null;

  const claims = verifyJwt(token, getSecret("JWT_REFRESH_SECRET"));
  if (!claims || claims.typ !== "refresh" || !claims.sid || !claims.sub) return null;

  const session = await Session.findOne({
    _id: claims.sid,
    userId: claims.sub,
    expiresAt: { $gt: new Date() },
  });
  if (!session) return null;

  const csrfCookie = getCookie(req, CSRF_COOKIE);
  const csrfHeader = req.get("X-CSRF-Token");
  if (
    !csrfCookie ||
    !csrfHeader ||
    !equalHash(csrfCookie, csrfHeader) ||
    !equalHash(hashToken(csrfHeader), session.csrfTokenHash)
  ) {
    return null;
  }
  if (!equalHash(hashToken(token), session.refreshTokenHash)) {
    await Session.deleteOne({ _id: session._id });
    return null;
  }

  const user = await User.findOne({ _id: claims.sub, status: "active" }).select(
    "name email individualProfile",
  );
  if (!user) {
    await session.deleteOne();
    return null;
  }

  const refreshToken = signRefreshToken(user._id, session._id);
  const accessToken = signAccessToken(user._id, session._id);
  const csrfToken = randomBytes(32).toString("base64url");
  const updatedSession = await Session.findOneAndUpdate(
    {
      _id: session._id,
      refreshTokenHash: session.refreshTokenHash,
      csrfTokenHash: session.csrfTokenHash,
      expiresAt: { $gt: new Date() },
    },
    {
      $set: {
        refreshTokenHash: hashToken(refreshToken),
        csrfTokenHash: hashToken(csrfToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
      },
    },
    { new: true },
  );
  if (!updatedSession) return null;

  return { user, accessToken, refreshToken, csrfToken };
}
