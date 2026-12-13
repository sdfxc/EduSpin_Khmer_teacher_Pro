import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import dotenv from "dotenv";
import {
  handleGenerateQuestions,
  handleGenerateLessonPlan,
  handleGenerateLessonArticle,
} from "./server/aiHandlers.js";
import {
  attachStudyGameWebSocketServer,
  getRoomSnapshot,
  handleTeacherSyncRoom,
  handleTeacherQuestionUpdate,
  handleTeacherSetAutoApprove,
  handleTeacherApproveStudents,
  handleTeacherDeclineStudent,
  handleStudentJoin,
  handleStudentAnswer,
} from "./server/studyGameRealtime.js";
import {
  attachAccountRealtimeSyncServer,
  broadcastProfileUpdate,
  broadcastWorkspaceUpdate,
} from "./server/accountRealtimeSync.js";
import {
  createSessionToken,
  getAccountProfileById,
  getActiveStorageBackend,
  listPublicAccountSummaries,
  loadWorkspace,
  loginCloudAccount,
  migrateLocalAccountsBatch,
  normalizeKey,
  oauthOrSessionSyncAccount,
  registerCloudAccount,
  resetCloudAccountPassword,
  saveWorkspace,
  updateCloudAccountProfile,
  verifySessionToken,
} from "./server/cloudflareAccountStore.js";

dotenv.config();

const app = express();
const PORT = 3000;

// Health check routes for Cloud Run deployment health checks & uptime monitors
app.get(["/api/health", "/health", "/_health", "/_ah/health", "/healthz"], (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

// Force JSON parsing with increased payload limits for images and PDFs
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// API route to generate MoEYS questions (supports up to 200 questions & chunked batches)
app.post("/api/generate-questions", async (req, res) => {
  const result = await handleGenerateQuestions(req.body);
  res.status(result.status).json(result.payload);
});

// API route to generate Cambodian MoEYS 5-step Lesson Plan
app.post("/api/generate-lesson-plan", async (req, res) => {
  const result = await handleGenerateLessonPlan(req.body);
  res.status(result.status).json(result.payload);
});

// API route to generate Comprehensive MoEYS Teaching Lesson Article & Summary Note
app.post("/api/generate-lesson-article", async (req, res) => {
  const result = await handleGenerateLessonArticle(req.body);
  res.status(result.status).json(result.payload);
});

// =========================================================================
// STUDY GAME REAL-TIME HTTP REST ENDPOINTS (SHARED WITH WEBSOCKET ENGINE)
// =========================================================================

app.use("/api/study-game", (req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  return next();
});

app.get("/api/study-game/state", (req, res) => {
  const teacherId = String(req.query.teacherId || "local");
  const classId = String(req.query.classId || "");
  if (!classId) return res.status(400).json({ error: "Missing classId" });
  return res.status(200).json(getRoomSnapshot(teacherId, classId));
});

app.post("/api/study-game/sync-room", (req, res) => {
  const { teacherId = "local", classId = "", ...payload } = req.body || {};
  if (!classId) return res.status(400).json({ error: "Missing classId" });
  return res.status(200).json(handleTeacherSyncRoom(teacherId, classId, payload));
});

app.post("/api/study-game/question", (req, res) => {
  const { teacherId = "local", classId = "", ...payload } = req.body || {};
  if (!classId) return res.status(400).json({ error: "Missing classId" });
  return res.status(200).json(handleTeacherQuestionUpdate(teacherId, classId, payload));
});

app.post("/api/study-game/auto-approve", (req, res) => {
  const { teacherId = "local", classId = "", autoApprove = false } = req.body || {};
  if (!classId) return res.status(400).json({ error: "Missing classId" });
  return res.status(200).json(handleTeacherSetAutoApprove(teacherId, classId, !!autoApprove));
});

app.post("/api/study-game/approve", (req, res) => {
  const { teacherId = "local", classId = "", studentIds = [] } = req.body || {};
  if (!classId) return res.status(400).json({ error: "Missing classId" });
  return res.status(200).json(handleTeacherApproveStudents(teacherId, classId, studentIds));
});

app.post("/api/study-game/decline", (req, res) => {
  const { teacherId = "local", classId = "", studentId = "" } = req.body || {};
  if (!classId || !studentId) return res.status(400).json({ error: "Missing classId or studentId" });
  return res.status(200).json(handleTeacherDeclineStudent(teacherId, classId, studentId));
});

app.get("/api/study-game/join", (req, res) => {
  const teacherId = String(req.query.teacherId || "local").trim() || "local";
  const classId = String(req.query.classId || "").trim();
  const name = String(req.query.name || "").trim();
  const id = String(req.query.id || "").trim();
  const emoji = String(req.query.emoji || "🧑‍🎓").trim() || "🧑‍🎓";
  const isApproved = req.query.isApproved === "true";

  if (!classId || (!name && !id)) {
    return res.status(400).json({ error: "Missing classId or student details" });
  }

  return res.status(200).json(
    handleStudentJoin(teacherId, classId, {
      id: id || `student-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: name || "សិស្ស",
      score: 0,
      emoji,
      gender: "ប្រុស",
      status: "សកម្ម",
      isApproved,
      classId,
    })
  );
});

app.post("/api/study-game/join", (req, res) => {
  const { teacherId = "local", classId = "", student } = req.body || {};
  if (!classId || !student) return res.status(400).json({ error: "Missing classId or student" });
  return res.status(200).json(handleStudentJoin(teacherId, classId, student));
});

app.post("/api/study-game/answer", (req, res) => {
  const { teacherId = "local", classId = "", ...payload } = req.body || {};
  if (!classId || !payload.studentId) return res.status(400).json({ error: "Missing classId or studentId" });
  return res.status(200).json(handleStudentAnswer(teacherId, classId, payload));
});

// =========================================================================
// CLOUDFLARE / SERVER ACCOUNT AUTHENTICATION & FULL WORKSPACE SYNC ROUTES
// =========================================================================

const SESSION_COOKIE_NAME = "eduspin_cloud_session";

function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function setSessionCookie(res: express.Response, token: string) {
  const maxAgeSec = 14 * 24 * 60 * 60;
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: express.Response) {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function isSameOriginOrCustomHeader(req: express.Request): boolean {
  if (req.headers["x-requested-with"] === "EduSpinPro") return true;
  const origin = req.headers.origin;
  const expectedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").trim().toLowerCase();
  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === expectedHost) return true;
    } catch {}
  }
  return false;
}

function extractSessionAuth(req: express.Request, requireCsrfForCookie = false): { accountId: string } | null {
  // 1. Primary: Authorization Bearer token held in client JS memory
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const verified = verifySessionToken(token);
    if (verified) return verified;
  }
  // 2. Fallback: HttpOnly Partitioned session cookie (with CSRF check on mutations)
  const cookieToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
  if (cookieToken) {
    if (requireCsrfForCookie && !isSameOriginOrCustomHeader(req)) {
      return null;
    }
    return verifySessionToken(cookieToken);
  }
  return null;
}

app.use(["/api/cloud-auth", "/api/cloud-sync"], (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  next();
});

app.get("/api/cloud-auth/accounts", async (_req, res) => {
  try {
    const result = await listPublicAccountSummaries();
    return res.status(200).json(result);
  } catch {
    return res.status(500).json({ error: "Failed to list accounts" });
  }
});

app.get("/api/cloud-auth/session", async (req, res) => {
  const session = extractSessionAuth(req, false);
  if (!session) {
    return res.status(200).json({ authenticated: false, storageBackend: getActiveStorageBackend() });
  }
  try {
    const account = await getAccountProfileById(session.accountId);
    if (!account) {
      clearSessionCookie(res);
      return res.status(200).json({ authenticated: false, storageBackend: getActiveStorageBackend() });
    }
    const freshToken = createSessionToken(session.accountId);
    const workspace = await loadWorkspace(session.accountId);
    return res.status(200).json({
      authenticated: true,
      account,
      token: freshToken,
      workspace,
      storageBackend: getActiveStorageBackend(),
    });
  } catch {
    return res.status(500).json({ error: "Failed to verify session" });
  }
});

app.post("/api/cloud-auth/logout", (req, res) => {
  if (!isSameOriginOrCustomHeader(req)) {
    return res.status(403).json({ error: "Forbidden" });
  }
  clearSessionCookie(res);
  return res.status(200).json({ ok: true });
});

// =========================================================================
// CLOUDFLARE TURNSTILE & CRYPTOGRAPHIC HUMAN VERIFICATION (NO-ROBOT SHIELD)
// =========================================================================

const HUMAN_CHALLENGE_SECRET =
  process.env.ACCOUNT_SESSION_SECRET && process.env.ACCOUNT_SESSION_SECRET.trim().length >= 16
    ? process.env.ACCOUNT_SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString("hex");

const usedHumanChallenges = new Map<string, number>();
const usedHumanTokens = new Map<string, number>();

function pruneUsedMap(map: Map<string, number>) {
  const now = Date.now();
  if (map.size < 200) return;
  for (const [k, exp] of map.entries()) {
    if (exp <= now) map.delete(k);
  }
}

function signHumanPayload(payloadStr: string): string {
  return crypto
    .createHmac("sha256", HUMAN_CHALLENGE_SECRET)
    .update(payloadStr)
    .digest("hex");
}

function safeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

function getTurnstileConfig() {
  const siteKey = (process.env.CLOUDFLARE_TURNSTILE_SITE_KEY || "").trim();
  const secretKey = (process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY || "").trim();
  const enabled = Boolean(siteKey && secretKey);
  return { siteKey: enabled ? siteKey : null, secretKey: enabled ? secretKey : null, enabled };
}

async function verifyHumanToken(
  token: string | undefined | null,
  remoteIp?: string
): Promise<{ valid: boolean; tokenId?: string; expiresAt?: number; error?: string }> {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken) {
    return {
      valid: false,
      error: "សូមធីកផ្ទៀងផ្ទាត់ថាអ្នកជាមនុស្ស (Verify you are human) មុនពេលបន្ត!",
    };
  }

  const turnstile = getTurnstileConfig();

  // 1. Official Cloudflare Turnstile siteverify when configured
  if (turnstile.enabled && !cleanToken.startsWith("cfh.")) {
    try {
      const form = new URLSearchParams();
      form.append("secret", turnstile.secretKey!);
      form.append("response", cleanToken);
      if (remoteIp) form.append("remoteip", remoteIp);

      const cfRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      const cfData: any = await cfRes.json().catch(() => null);
      if (cfData?.success) {
        return { valid: true };
      }
      return {
        valid: false,
        error: "ការផ្ទៀងផ្ទាត់ Cloudflare មិនត្រឹមត្រូវ ឬផុតកំណត់។ សូមធីកម្ដងទៀត!",
      };
    } catch {
      return {
        valid: false,
        error: "មិនអាចផ្ទៀងផ្ទាត់ Cloudflare បានទេ។ សូមព្យាយាមម្ដងទៀត!",
      };
    }
  }

  // 2. Server-signed Cloudflare Edge Shield cryptographic human token
  if (!cleanToken.startsWith("cfh.")) {
    return {
      valid: false,
      error: "ការផ្ទៀងផ្ទាត់មនុស្សមិនត្រឹមត្រូវ។ សូមធីកប្រអប់ Verify you are human ម្ដងទៀត!",
    };
  }

  const parts = cleanToken.split(".");
  if (parts.length !== 3) {
    return { valid: false, error: "Invalid human verification token" };
  }
  const [, payloadB64, sigHex] = parts;
  const expectedSig = signHumanPayload(`token:${payloadB64}`);
  if (!safeHexEqual(sigHex, expectedSig)) {
    return { valid: false, error: "Invalid human verification signature" };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    const now = Date.now();
    if (!parsed?.tid || typeof parsed.exp !== "number" || now > parsed.exp) {
      return {
        valid: false,
        error: "ការផ្ទៀងផ្ទាត់ផុតកំណត់ហើយ។ សូមធីកប្រអប់ Verify you are human ម្ដងទៀត!",
      };
    }
    pruneUsedMap(usedHumanTokens);
    if (usedHumanTokens.has(parsed.tid)) {
      return {
        valid: false,
        error: "ការផ្ទៀងផ្ទាត់ត្រូវបានប្រើរួចហើយ។ សូមធីកប្រអប់ Verify you are human ម្ដងទៀត!",
      };
    }
    return { valid: true, tokenId: String(parsed.tid), expiresAt: parsed.exp };
  } catch {
    return { valid: false, error: "Malformed human verification token" };
  }
}

app.get("/api/cloud-auth/human-config", (_req, res) => {
  const turnstile = getTurnstileConfig();
  const storageBackend = getActiveStorageBackend();
  return res.status(200).json({
    turnstileSiteKey: turnstile.siteKey,
    turnstileEnabled: turnstile.enabled,
    storageBackend,
    cloudflareActive: turnstile.enabled || storageBackend !== "local-cloud-server",
  });
});

app.post("/api/cloud-auth/human-challenge", (_req, res) => {
  const challengeId = crypto.randomBytes(12).toString("hex");
  const nonce = crypto.randomBytes(12).toString("hex");
  const difficulty = 3; // 3 leading hex zeros (~4096 SHA-256 hashes, ~30-60ms in browser)
  const issuedAt = Date.now();
  const expiresAt = issuedAt + 3 * 60 * 1000;
  const sig = signHumanPayload(`challenge:${challengeId}:${nonce}:${difficulty}:${issuedAt}:${expiresAt}`);
  return res.status(200).json({
    challengeId,
    nonce,
    difficulty,
    issuedAt,
    expiresAt,
    sig,
  });
});

app.post("/api/cloud-auth/human-verify", (req, res) => {
  const { challengeId, nonce, difficulty, issuedAt, expiresAt, sig, solution } = req.body || {};
  const diffNum = Number(difficulty || 3);
  const issuedNum = Number(issuedAt || 0);
  const expNum = Number(expiresAt || 0);
  const solStr = String(solution ?? "");

  if (!challengeId || !nonce || !sig || !solStr || !expNum) {
    return res.status(400).json({ ok: false, error: "Missing verification parameters" });
  }
  if (Date.now() > expNum) {
    return res.status(400).json({ ok: false, error: "Challenge expired, please tick again" });
  }
  const expectedSig = signHumanPayload(
    `challenge:${challengeId}:${nonce}:${diffNum}:${issuedNum}:${expNum}`
  );
  if (!safeHexEqual(String(sig), expectedSig)) {
    return res.status(400).json({ ok: false, error: "Invalid challenge signature" });
  }

  pruneUsedMap(usedHumanChallenges);
  if (usedHumanChallenges.has(String(challengeId))) {
    return res.status(400).json({ ok: false, error: "Challenge already used" });
  }

  const hash = crypto
    .createHash("sha256")
    .update(`${challengeId}:${nonce}:${solStr}`)
    .digest("hex");
  const prefix = "0".repeat(Math.max(1, Math.min(4, diffNum)));
  if (!hash.startsWith(prefix)) {
    return res.status(400).json({ ok: false, error: "Human verification proof invalid" });
  }

  usedHumanChallenges.set(String(challengeId), expNum);

  const tokenId = crypto.randomBytes(12).toString("hex");
  const tokenExp = Date.now() + 5 * 60 * 1000;
  const payloadB64 = Buffer.from(JSON.stringify({ tid: tokenId, exp: tokenExp })).toString("base64url");
  const tokenSig = signHumanPayload(`token:${payloadB64}`);
  const token = `cfh.${payloadB64}.${tokenSig}`;

  return res.status(200).json({
    ok: true,
    token,
    expiresAt: tokenExp,
  });
});

app.post("/api/cloud-auth/register", async (req, res) => {
  try {
    const {
      name,
      schoolName,
      subjects,
      username,
      email,
      password,
      authProvider,
      initialWorkspace,
      humanToken,
      requireHumanVerify,
    } = req.body || {};

    let verifiedHuman: { valid: boolean; tokenId?: string; expiresAt?: number; error?: string } | null = null;
    if (getTurnstileConfig().enabled || requireHumanVerify || humanToken) {
      verifiedHuman = await verifyHumanToken(humanToken, req.ip);
      if (!verifiedHuman.valid) {
        return res.status(400).json({ error: verifiedHuman.error || "Human verification required" });
      }
    }

    const result = await registerCloudAccount({
      name: String(name || ""),
      schoolName: String(schoolName || ""),
      subjects: typeof subjects === "string" ? subjects : undefined,
      username: String(username || ""),
      email: typeof email === "string" ? email : undefined,
      password: String(password || ""),
      authProvider,
      initialWorkspace,
    });
    if ("error" in result) {
      return res.status(result.status).json({ error: result.error });
    }
    if (verifiedHuman?.tokenId && verifiedHuman.expiresAt) {
      usedHumanTokens.set(verifiedHuman.tokenId, verifiedHuman.expiresAt);
    }
    setSessionCookie(res, result.token);
    return res.status(201).json(result);
  } catch {
    return res.status(500).json({ error: "Failed to register account" });
  }
});

app.post("/api/cloud-auth/login", async (req, res) => {
  try {
    const {
      identifier,
      password,
      legacyLocalAccount,
      initialWorkspace,
      humanToken,
      requireHumanVerify,
    } = req.body || {};

    let verifiedHuman: { valid: boolean; tokenId?: string; expiresAt?: number; error?: string } | null = null;
    if (getTurnstileConfig().enabled || requireHumanVerify || humanToken) {
      verifiedHuman = await verifyHumanToken(humanToken, req.ip);
      if (!verifiedHuman.valid) {
        return res.status(400).json({ error: verifiedHuman.error || "Human verification required" });
      }
    }

    const result = await loginCloudAccount({
      identifier: String(identifier || ""),
      password: String(password || ""),
      legacyLocalAccount,
      initialWorkspace,
    });
    if ("error" in result) {
      return res.status(result.status).json({ error: result.error });
    }
    if (verifiedHuman?.tokenId && verifiedHuman.expiresAt) {
      usedHumanTokens.set(verifiedHuman.tokenId, verifiedHuman.expiresAt);
    }
    setSessionCookie(res, result.token);
    return res.status(200).json(result);
  } catch {
    return res.status(500).json({ error: "Failed to sign in" });
  }
});

app.post("/api/cloud-auth/oauth-sync", async (req, res) => {
  try {
    const { account, initialWorkspace } = req.body || {};
    if (!account || typeof account !== "object") {
      return res.status(400).json({ error: "Missing account details" });
    }
    const existingSession = extractSessionAuth(req, true);
    const result = await oauthOrSessionSyncAccount({
      account,
      authenticatedAccountId: existingSession?.accountId || null,
      initialWorkspace,
    });
    if ("error" in result) {
      return res.status(result.status).json({ error: result.error, requiresPassword: result.requiresPassword });
    }
    setSessionCookie(res, result.token);
    return res.status(200).json(result);
  } catch {
    return res.status(500).json({ error: "Failed to sync account" });
  }
});

app.post("/api/cloud-auth/migrate-local-accounts", async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const result = await migrateLocalAccountsBatch(items);
    return res.status(200).json(result);
  } catch {
    return res.status(500).json({ error: "Failed to migrate accounts" });
  }
});

app.post("/api/cloud-auth/reset-password", async (req, res) => {
  try {
    const { identifier, newPassword, verifyEmail, verifySchoolName } = req.body || {};
    const existingSession = extractSessionAuth(req, true);
    const result = await resetCloudAccountPassword({
      identifier: String(identifier || ""),
      newPassword: String(newPassword || ""),
      authenticatedAccountId: existingSession?.accountId || null,
      verifyEmail: typeof verifyEmail === "string" ? verifyEmail : undefined,
      verifySchoolName: typeof verifySchoolName === "string" ? verifySchoolName : undefined,
    });
    if ("error" in result) {
      return res.status(result.status).json({ error: result.error });
    }
    setSessionCookie(res, result.token);
    return res.status(200).json(result);
  } catch {
    return res.status(500).json({ error: "Failed to reset password" });
  }
});

app.get("/api/cloud-sync/workspace", async (req, res) => {
  const session = extractSessionAuth(req, false);
  if (!session) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const requestedId = normalizeKey(String(req.query.accountId || session.accountId));
  if (requestedId !== session.accountId) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    const workspace = await loadWorkspace(session.accountId);
    return res.status(200).json({
      ok: true,
      workspace,
      storageBackend: getActiveStorageBackend(),
    });
  } catch {
    return res.status(500).json({ error: "Failed to load workspace" });
  }
});

app.post("/api/cloud-sync/workspace", async (req, res) => {
  const session = extractSessionAuth(req, true);
  if (!session) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const { accountId, teacherProfile, classes, storageDump, dataCounts, clientId } = req.body || {};
  const targetId = normalizeKey(String(accountId || session.accountId));
  if (targetId !== session.accountId) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    const workspace = await saveWorkspace(session.accountId, {
      teacherProfile,
      classes: Array.isArray(classes) ? classes : [],
      storageDump: storageDump && typeof storageDump === "object" ? storageDump : {},
      dataCounts,
    });
    const originClientId = String(req.headers["x-client-id"] || clientId || "").trim() || null;
    broadcastWorkspaceUpdate(session.accountId, workspace, originClientId);
    return res.status(200).json({
      ok: true,
      workspace,
      version: workspace.version,
      dataCounts: workspace.dataCounts,
      updatedAt: workspace.updatedAt,
      storageBackend: getActiveStorageBackend(),
    });
  } catch {
    return res.status(500).json({ error: "Failed to save workspace" });
  }
});

app.post("/api/cloud-sync/profile", async (req, res) => {
  const session = extractSessionAuth(req, true);
  if (!session) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const { accountId, profile, clientId } = req.body || {};
  const targetId = normalizeKey(String(accountId || session.accountId));
  if (targetId !== session.accountId) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    const updated = await updateCloudAccountProfile(session.accountId, profile || {});
    if (!updated) {
      return res.status(404).json({ error: "Account not found" });
    }
    const originClientId = String(req.headers["x-client-id"] || clientId || "").trim() || null;
    broadcastProfileUpdate(session.accountId, updated, originClientId);
    return res.status(200).json({
      ok: true,
      account: updated,
      storageBackend: getActiveStorageBackend(),
    });
  } catch {
    return res.status(500).json({ error: "Failed to update profile" });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const cwdDist = path.join(process.cwd(), "dist");
    const localDist = path.join(__dirname, "../dist");
    const directDist = __dirname;

    let distPath = cwdDist;
    if (fs.existsSync(path.join(cwdDist, "index.html"))) {
      distPath = cwdDist;
    } else if (fs.existsSync(path.join(directDist, "index.html"))) {
      distPath = directDist;
    } else if (fs.existsSync(path.join(localDist, "index.html"))) {
      distPath = localDist;
    }

    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      const indexPath = path.join(distPath, "index.html");
      res.sendFile(indexPath, (err) => {
        if (err) {
          console.error("Error serving index.html:", err);
          res
            .status(200)
            .send(
              '<!DOCTYPE html><html><head><title>Teacher EduSpin</title></head><body><div id="root"></div></body></html>'
            );
        }
      });
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Attach real-time Study Game & Multi-Device Account Sync WebSocket servers on same port (3000)
  attachStudyGameWebSocketServer(server);
  attachAccountRealtimeSyncServer(server);

  // Handle termination signals gracefully for Cloud Run
  const shutdown = () => {
    console.log("Shutting down server gracefully...");
    server.close(() => {
      console.log("Server closed.");
      process.exit(0);
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

startServer().catch((err) => {
  console.error("Critical server startup error:", err);
  process.exit(1);
});
