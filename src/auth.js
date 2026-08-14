import crypto from "crypto";

const APP_PASSWORD = process.env.APP_PASSWORD || "";
const SESSION_SECRET = process.env.SESSION_SECRET || APP_PASSWORD;
const COOKIE_NAME = "auth";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 90;

function sign(value) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("hex");
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function authEnabled() {
  return !!APP_PASSWORD;
}

export function checkPassword(candidate) {
  return authEnabled() && safeEqual(candidate || "", APP_PASSWORD);
}

export function makeSessionCookie() {
  const value = "authenticated";
  const token = `${value}.${sign(value)}`;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=${token}; HttpOnly; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`;
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function isValidSession(token) {
  if (!token) return false;
  const [value, sig] = token.split(".");
  if (!value || !sig) return false;
  try {
    return safeEqual(sig, sign(value));
  } catch {
    return false;
  }
}

export function requireAuth(req, res, next) {
  if (!authEnabled()) return next();

  const cookies = parseCookies(req.headers.cookie);
  if (isValidSession(cookies[COOKIE_NAME])) return next();

  if (req.path.startsWith("/api/")) {
    return res.status(401).json({ error: "unauthorized" });
  }
  return res.redirect("/login.html");
}
