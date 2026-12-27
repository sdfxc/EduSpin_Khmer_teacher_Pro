import crypto from "crypto";
import {
  AccountWorkspaceSnapshot,
  TeacherProfileRecord,
  adminCreateTeacherAccount,
  adminDeleteTeacherAccount,
  adminListTeacherAccounts,
  adminResetTeacherPassword,
  adminSetTeacherRole,
  claimInitialAdmin,
  createSessionToken,
  deleteUserWorkspace,
  getAccountProfileById,
  getActiveStorageBackend,
  getAdminStatusForAccount,
  loadWorkspace,
  loadWorkspaceVersionMeta,
  loginCloudAccount,
  migrateLocalAccountsBatch,
  normalizeKey,
  oauthOrSessionSyncAccount,
  registerCloudAccount,
  resetCloudAccountPassword,
  saveWorkspace,
  updateCloudAccountProfile,
  verifyActiveAccountSession,
  verifySessionToken,
} from "./cloudflareAccountStore.js";

const SESSION_COOKIE_NAME = "eduspin_cloud_session";
export const DEFAULT_TURNSTILE_SITE_KEY = "0x4AAAAAAGtSQ3ieFGJ2HhTv";

let cachedHumanChallengeSecret: string | null = null;
function getHumanChallengeSecret(): string {
  const envSeed =
    process.env.ACCOUNT_SESSION_SECRET?.trim() ||
    process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY?.trim() ||
    process.env.TURNSTILE_SECRET?.trim() ||
    process.env.CLOUDFLARE_API_TOKEN?.trim() ||
    process.env.VERCEL_PROJECT_ID?.trim() ||
    "";
  if (envSeed.length >= 12) {
    return crypto.createHash("sha256").update(`eduspin-human-v1:${envSeed}`).digest("hex");
  }
  if (!cachedHumanChallengeSecret) {
    cachedHumanChallengeSecret = crypto.randomBytes(32).toString("hex");
  }
  return cachedHumanChallengeSecret;
}

const usedHumanChallenges = new Map<string, number>();
const usedHumanTokens = new Map<string, number>();

// Lightweight sliding-window rate limiter against brute-force login/reset/signup spam
const rateLimitBuckets = new Map<string, number[]>();
function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  if (rateLimitBuckets.size > 2000) {
    for (const [k, stamps] of rateLimitBuckets.entries()) {
      const fresh = stamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0) rateLimitBuckets.delete(k);
      else rateLimitBuckets.set(k, fresh);
    }
  }
  const existing = (rateLimitBuckets.get(bucketKey) || []).filter((t) => now - t < windowMs);
  if (existing.length >= maxRequests) {
    rateLimitBuckets.set(bucketKey, existing);
    return false;
  }
  existing.push(now);
  rateLimitBuckets.set(bucketKey, existing);
  return true;
}

export interface CloudRouteRequest {
  method: string;
  action: string;
  body: any;
  query: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
}

export interface CloudRouteResponse {
  status: number;
  payload: Record<string, any>;
  setCookie?: string;
  broadcastWorkspace?: {
    accountId: string;
    workspace: AccountWorkspaceSnapshot;
    originClientId: string | null;
  };
  broadcastProfile?: {
    accountId: string;
    account: TeacherProfileRecord;
    originClientId: string | null;
  };
  revokeAccountId?: string;
}

function getHeader(headers: Record<string, string | string[] | undefined>, name: string): string {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers || {})) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? String(v[0] || "") : String(v || "");
    }
  }
  return "";
}

function getQueryValue(query: Record<string, string | string[] | undefined>, name: string): string {
  const val = query?.[name];
  if (Array.isArray(val)) return String(val[0] || "");
  return val !== undefined ? String(val) : "";
}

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

function buildSetSessionCookie(token: string): string {
  const maxAgeSec = 14 * 24 * 60 * 60;
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

function buildClearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
}

function isSameOriginOrCustomHeader(headers: Record<string, string | string[] | undefined>): boolean {
  if (getHeader(headers, "x-requested-with") === "EduSpinPro") return true;
  const origin = getHeader(headers, "origin");
  const expectedHost = (getHeader(headers, "x-forwarded-host") || getHeader(headers, "host")).trim().toLowerCase();
  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === expectedHost) return true;
    } catch {}
  }
  return false;
}

function extractSessionAuth(
  headers: Record<string, string | string[] | undefined>,
  requireCsrfForCookie = false
): { accountId: string; sessionVersion: number } | null {
  // 1. Primary: Authorization Bearer token held in client JS memory
  const authHeader = getHeader(headers, "authorization");
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const verified = verifySessionToken(token);
    if (verified) return verified;
  }
  // 2. Fallback: HttpOnly Partitioned session cookie (with CSRF check on mutations)
  const cookieToken = parseCookieValue(getHeader(headers, "cookie"), SESSION_COOKIE_NAME);
  if (cookieToken) {
    if (requireCsrfForCookie && !isSameOriginOrCustomHeader(headers)) {
      return null;
    }
    return verifySessionToken(cookieToken);
  }
  return null;
}

async function requireActiveSession(
  headers: Record<string, string | string[] | undefined>,
  requireCsrfForCookie = false,
  forceRefresh = false
): Promise<{ accountId: string; sessionVersion: number } | null> {
  const session = extractSessionAuth(headers, requireCsrfForCookie);
  if (!session) return null;
  const check = await verifyActiveAccountSession(session.accountId, session.sessionVersion, { forceRefresh });
  if (!check.valid) return null;
  return session;
}

function pruneUsedMap(map: Map<string, number>) {
  const now = Date.now();
  if (map.size < 200) return;
  for (const [k, exp] of map.entries()) {
    if (exp <= now) map.delete(k);
  }
}

function signHumanPayload(payloadStr: string): string {
  return crypto.createHmac("sha256", getHumanChallengeSecret()).update(payloadStr).digest("hex");
}

function safeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

export function getTurnstileConfig() {
  const siteKey = (
    process.env.CLOUDFLARE_TURNSTILE_SITE_KEY ||
    process.env.TURNSTILE_SITE_KEY ||
    process.env.VITE_CLOUDFLARE_TURNSTILE_SITE_KEY ||
    DEFAULT_TURNSTILE_SITE_KEY
  ).trim();
  const secretKey = (
    process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY ||
    process.env.TURNSTILE_SECRET ||
    ""
  ).trim();
  const expectedHostnames = new Set(
    (process.env.TURNSTILE_HOSTNAMES || "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );
  const enabled = Boolean(siteKey && secretKey);
  return {
    siteKey: enabled ? siteKey : null,
    configuredSiteKey: siteKey || null,
    secretKey: enabled ? secretKey : null,
    expectedHostnames,
    enabled,
  };
}

export async function verifyHumanToken(
  token: string | undefined | null,
  options?: { remoteIp?: string; expectedAction?: string }
): Promise<{ valid: boolean; tokenId?: string; expiresAt?: number; error?: string }> {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken || cleanToken.length > 2048) {
    return {
      valid: false,
      error: "សូមធីកផ្ទៀងផ្ទាត់ថាអ្នកជាមនុស្ស (Verify you are human) មុនពេលបន្ត!",
    };
  }

  const turnstile = getTurnstileConfig();

  // 1. Canonical Cloudflare Turnstile server-side siteverify
  if (turnstile.enabled && !cleanToken.startsWith("cfh.")) {
    try {
      const form = new URLSearchParams({
        secret: turnstile.secretKey!,
        response: cleanToken,
      });
      if (options?.remoteIp) {
        form.set("remoteip", options.remoteIp);
      }

      const cfRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: AbortSignal.timeout(10_000),
        body: form,
      });
      if (!cfRes.ok) {
        return {
          valid: false,
          error: "មិនអាចផ្ទៀងផ្ទាត់ Cloudflare បានទេ។ សូមព្យាយាមម្ដងទៀត!",
        };
      }
      const cfData: any = await cfRes.json().catch(() => null);
      if (!cfData?.success) {
        return {
          valid: false,
          error: "ការផ្ទៀងផ្ទាត់ Cloudflare មិនត្រឹមត្រូវ ឬផុតកំណត់។ សូមធីកម្ដងទៀត!",
        };
      }
      if (options?.expectedAction && cfData.action && cfData.action !== options.expectedAction) {
        return {
          valid: false,
          error: "ការផ្ទៀងផ្ទាត់ Cloudflare មិនត្រូវគ្នានឹងសកម្មភាពនេះទេ។ សូមធីកម្ដងទៀត!",
        };
      }
      if (
        turnstile.expectedHostnames.size > 0 &&
        !turnstile.expectedHostnames.has(String(cfData.hostname || "").toLowerCase())
      ) {
        return {
          valid: false,
          error: "Domain មិនត្រូវបានអនុញ្ញាតក្នុងការផ្ទៀងផ្ទាត់ Cloudflare ទេ។",
        };
      }
      return { valid: true };
    } catch {
      return {
        valid: false,
        error: "មិនអាចផ្ទៀងផ្ទាត់ Cloudflare បានទេ។ សូមព្យាយាមម្ដងទៀត!",
      };
    }
  }

  // 2. Server-signed Cloudflare Edge Shield cryptographic human token (stateless HMAC-signed fallback)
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

export async function handleCloudAuthRoute(req: CloudRouteRequest): Promise<CloudRouteResponse> {
  const method = req.method.toUpperCase();
  const action = req.action.replace(/^\/+|\/+$/g, "");
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const remoteIp =
    getHeader(req.headers, "cf-connecting-ip") ||
    getHeader(req.headers, "x-forwarded-for").split(",")[0]?.trim() ||
    req.ip ||
    undefined;

  if (action === "accounts" && method === "GET") {
    const session = await requireActiveSession(req.headers, false, false);
    if (!session) {
      return {
        status: 401,
        payload: { error: "Unauthorized" },
      };
    }
    try {
      const account = await getAccountProfileById(session.accountId);
      const list = account
        ? [
            {
              id: account.id,
              username: account.username || account.id,
              name: account.name,
              schoolName: account.schoolName,
              avatarUrl: account.avatarUrl,
              authProvider: account.authProvider,
            },
          ]
        : [];
      return {
        status: 200,
        payload: {
          accounts: list,
          totalAccountsCount: list.length,
          storageBackend: getActiveStorageBackend(),
        },
      };
    } catch {
      return { status: 500, payload: { error: "Failed to load account summary" } };
    }
  }

  if (action === "session" && method === "GET") {
    const session = await requireActiveSession(req.headers, false, true);
    if (!session) {
      return {
        status: 200,
        setCookie: buildClearSessionCookie(),
        payload: { authenticated: false, storageBackend: getActiveStorageBackend() },
      };
    }
    try {
      const account = await getAccountProfileById(session.accountId);
      if (!account) {
        return {
          status: 200,
          setCookie: buildClearSessionCookie(),
          payload: { authenticated: false, storageBackend: getActiveStorageBackend() },
        };
      }
      const freshToken = createSessionToken(session.accountId, session.sessionVersion);
      const workspace = await loadWorkspace(session.accountId);
      return {
        status: 200,
        payload: {
          authenticated: true,
          account,
          token: freshToken,
          workspace,
          storageBackend: getActiveStorageBackend(),
        },
      };
    } catch {
      return { status: 500, payload: { error: "Failed to verify session" } };
    }
  }

  if (action === "logout" && method === "POST") {
    if (!isSameOriginOrCustomHeader(req.headers)) {
      return { status: 403, payload: { error: "Forbidden" } };
    }
    return {
      status: 200,
      setCookie: buildClearSessionCookie(),
      payload: { ok: true },
    };
  }

  if (action === "human-config" && method === "GET") {
    const turnstile = getTurnstileConfig();
    const storageBackend = getActiveStorageBackend();
    return {
      status: 200,
      payload: {
        turnstileSiteKey: turnstile.siteKey,
        turnstileEnabled: turnstile.enabled,
        storageBackend,
        cloudflareActive: turnstile.enabled || storageBackend !== "local-cloud-server",
      },
    };
  }

  if (action === "human-challenge" && method === "POST") {
    const challengeId = crypto.randomBytes(12).toString("hex");
    const nonce = crypto.randomBytes(12).toString("hex");
    const difficulty = 3;
    const issuedAt = Date.now();
    const expiresAt = issuedAt + 3 * 60 * 1000;
    const sig = signHumanPayload(`challenge:${challengeId}:${nonce}:${difficulty}:${issuedAt}:${expiresAt}`);
    return {
      status: 200,
      payload: { challengeId, nonce, difficulty, issuedAt, expiresAt, sig },
    };
  }

  if (action === "human-verify" && method === "POST") {
    const { challengeId, nonce, difficulty, issuedAt, expiresAt, sig, solution } = body;
    const diffNum = Number(difficulty || 3);
    const issuedNum = Number(issuedAt || 0);
    const expNum = Number(expiresAt || 0);
    const solStr = String(solution ?? "");

    if (!challengeId || !nonce || !sig || !solStr || !expNum) {
      return { status: 400, payload: { ok: false, error: "Missing verification parameters" } };
    }
    if (Date.now() > expNum) {
      return { status: 400, payload: { ok: false, error: "Challenge expired, please tick again" } };
    }
    const expectedSig = signHumanPayload(
      `challenge:${challengeId}:${nonce}:${diffNum}:${issuedNum}:${expNum}`
    );
    if (!safeHexEqual(String(sig), expectedSig)) {
      return { status: 400, payload: { ok: false, error: "Invalid challenge signature" } };
    }

    pruneUsedMap(usedHumanChallenges);
    if (usedHumanChallenges.has(String(challengeId))) {
      return { status: 400, payload: { ok: false, error: "Challenge already used" } };
    }

    const hash = crypto
      .createHash("sha256")
      .update(`${challengeId}:${nonce}:${solStr}`)
      .digest("hex");
    const prefix = "0".repeat(Math.max(1, Math.min(4, diffNum)));
    if (!hash.startsWith(prefix)) {
      return { status: 400, payload: { ok: false, error: "Human verification proof invalid" } };
    }

    usedHumanChallenges.set(String(challengeId), expNum);

    const tokenId = crypto.randomBytes(12).toString("hex");
    const tokenExp = Date.now() + 5 * 60 * 1000;
    const payloadB64 = Buffer.from(JSON.stringify({ tid: tokenId, exp: tokenExp })).toString("base64url");
    const tokenSig = signHumanPayload(`token:${payloadB64}`);
    const token = `cfh.${payloadB64}.${tokenSig}`;

    return {
      status: 200,
      payload: { ok: true, token, expiresAt: tokenExp },
    };
  }

  if (action === "register" && method === "POST") {
    const rlKey = `register:${remoteIp || "unknown"}`;
    if (!checkRateLimit(rlKey, 12, 15 * 60 * 1000)) {
      return { status: 429, payload: { error: "សំណើច្រើនពេក — សូមរង់ចាំបន្តិចមុននឹងបង្កើតគណនីថ្មី!" } };
    }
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
      } = body;

      let verifiedHuman: { valid: boolean; tokenId?: string; expiresAt?: number; error?: string } | null = null;
      if (getTurnstileConfig().enabled || requireHumanVerify || humanToken) {
        verifiedHuman = await verifyHumanToken(humanToken, { remoteIp, expectedAction: "signup" });
        if (!verifiedHuman.valid) {
          return {
            status: 403,
            payload: { error: verifiedHuman.error || "Human verification required" },
          };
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
        return { status: result.status, payload: { error: result.error } };
      }
      if (verifiedHuman?.tokenId && verifiedHuman.expiresAt) {
        usedHumanTokens.set(verifiedHuman.tokenId, verifiedHuman.expiresAt);
      }
      return {
        status: 201,
        setCookie: buildSetSessionCookie(result.token),
        payload: result,
      };
    } catch (err: any) {
      console.error("[CloudAuth] register failed:", err?.message || String(err));
      return { status: 503, payload: { error: "មិនអាចរក្សាទុកគណនីទៅ Cloud បានទេ សូមព្យាយាមម្ដងទៀត!" } };
    }
  }

  if (action === "login" && method === "POST") {
    const idKey = normalizeKey(String(body?.identifier || ""));
    if (
      !checkRateLimit(`login:ip:${remoteIp || "unknown"}`, 25, 10 * 60 * 1000) ||
      (idKey && !checkRateLimit(`login:id:${idKey}`, 10, 10 * 60 * 1000))
    ) {
      return { status: 429, payload: { error: "ព្យាយាមចូលច្រើនដងពេក — សូមរង់ចាំ ១០ នាទី!" } };
    }
    try {
      const {
        identifier,
        password,
        legacyLocalAccount,
        initialWorkspace,
        humanToken,
        requireHumanVerify,
      } = body;

      let verifiedHuman: { valid: boolean; tokenId?: string; expiresAt?: number; error?: string } | null = null;
      if (getTurnstileConfig().enabled || requireHumanVerify || humanToken) {
        verifiedHuman = await verifyHumanToken(humanToken, { remoteIp, expectedAction: "login" });
        if (!verifiedHuman.valid) {
          return {
            status: 403,
            payload: { error: verifiedHuman.error || "Human verification required" },
          };
        }
      }

      const result = await loginCloudAccount({
        identifier: String(identifier || ""),
        password: String(password || ""),
        legacyLocalAccount,
        initialWorkspace,
      });
      if ("error" in result) {
        return { status: result.status, payload: { error: result.error } };
      }
      if (verifiedHuman?.tokenId && verifiedHuman.expiresAt) {
        usedHumanTokens.set(verifiedHuman.tokenId, verifiedHuman.expiresAt);
      }
      return {
        status: 200,
        setCookie: buildSetSessionCookie(result.token),
        payload: result,
      };
    } catch (err: any) {
      console.error("[CloudAuth] login failed:", err?.message || String(err));
      return { status: 503, payload: { error: "មិនអាចផ្ទៀងផ្ទាត់គណនីលើ Cloud បានទេ សូមព្យាយាមម្ដងទៀត!" } };
    }
  }

  if (action === "oauth-sync" && method === "POST") {
    if (!checkRateLimit(`oauth:${remoteIp || "unknown"}`, 25, 10 * 60 * 1000)) {
      return { status: 429, payload: { error: "សំណើច្រើនពេក — សូមរង់ចាំបន្តិច!" } };
    }
    try {
      const { account, initialWorkspace } = body;
      if (!account || typeof account !== "object") {
        return { status: 400, payload: { error: "Missing account details" } };
      }
      const existingSession = await requireActiveSession(req.headers, true, true);
      const result = await oauthOrSessionSyncAccount({
        account,
        authenticatedAccountId: existingSession?.accountId || null,
        initialWorkspace,
      });
      if ("error" in result) {
        return {
          status: result.status,
          payload: { error: result.error, requiresPassword: result.requiresPassword },
        };
      }
      return {
        status: 200,
        setCookie: buildSetSessionCookie(result.token),
        payload: result,
      };
    } catch {
      return { status: 500, payload: { error: "Failed to sync account" } };
    }
  }

  if (action === "migrate-local-accounts" && method === "POST") {
    const session = await requireActiveSession(req.headers, true, true);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    try {
      const items = Array.isArray(body?.items) ? body.items : [];
      // Strictly allow migrating only the currently authenticated user's own legacy local record
      const ownedItems = items.filter((item: any) => {
        const rawId = item?.account?.id || item?.account?.username || item?.account?.email;
        return normalizeKey(rawId || "") === session.accountId;
      });
      const result = await migrateLocalAccountsBatch(ownedItems);
      return { status: 200, payload: result };
    } catch {
      return { status: 500, payload: { error: "Failed to migrate accounts" } };
    }
  }

  if (action === "reset-password" && method === "POST") {
    const idKey = normalizeKey(String(body?.identifier || ""));
    if (
      !checkRateLimit(`reset:ip:${remoteIp || "unknown"}`, 10, 15 * 60 * 1000) ||
      (idKey && !checkRateLimit(`reset:id:${idKey}`, 5, 15 * 60 * 1000))
    ) {
      return { status: 429, payload: { error: "សំណើប្ដូរលេខសម្ងាត់ច្រើនពេក — សូមរង់ចាំបន្តិច!" } };
    }
    try {
      const { identifier, newPassword, verifyEmail, verifySchoolName } = body;
      const existingSession = await requireActiveSession(req.headers, true, true);
      const result = await resetCloudAccountPassword({
        identifier: String(identifier || ""),
        newPassword: String(newPassword || ""),
        authenticatedAccountId: existingSession?.accountId || null,
        verifyEmail: typeof verifyEmail === "string" ? verifyEmail : undefined,
        verifySchoolName: typeof verifySchoolName === "string" ? verifySchoolName : undefined,
      });
      if ("error" in result) {
        return { status: result.status, payload: { error: result.error } };
      }
      return {
        status: 200,
        setCookie: buildSetSessionCookie(result.token),
        payload: result,
        revokeAccountId: result.account.id,
      };
    } catch {
      return { status: 500, payload: { error: "Failed to reset password" } };
    }
  }

  // =========================================================================
  // ADMIN ACCOUNT MANAGEMENT ROUTES (Strict server-side session + admin RBAC)
  // =========================================================================

  if (action === "admin-status" && method === "GET") {
    const session = await requireActiveSession(req.headers, false, true);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    try {
      const status = await getAdminStatusForAccount(session.accountId);
      return { status: 200, payload: status };
    } catch (err) {
      console.error("[Admin] admin-status failed:", err);
      return { status: 500, payload: { error: "Failed to check admin status" } };
    }
  }

  if (action === "admin-claim" && method === "POST") {
    const session = await requireActiveSession(req.headers, true, true);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    try {
      const result = await claimInitialAdmin(session.accountId);
      if ("error" in result) {
        return { status: result.status, payload: { error: result.error } };
      }
      return { status: 200, payload: result };
    } catch {
      return { status: 500, payload: { error: "Failed to claim admin role" } };
    }
  }

  if (action === "admin-users" && method === "GET") {
    const session = await requireActiveSession(req.headers, false, true);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    try {
      const result = await adminListTeacherAccounts(session.accountId);
      if ("error" in result) {
        return { status: result.status, payload: { error: result.error } };
      }
      return { status: 200, payload: result };
    } catch {
      return { status: 500, payload: { error: "Failed to load teacher accounts" } };
    }
  }

  if (action === "admin-create-user" && method === "POST") {
    const session = await requireActiveSession(req.headers, true, true);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    try {
      const result = await adminCreateTeacherAccount(session.accountId, {
        name: String(body?.name || ""),
        username: String(body?.username || ""),
        password: String(body?.password || ""),
        email: typeof body?.email === "string" ? body.email : undefined,
        schoolName: typeof body?.schoolName === "string" ? body.schoolName : undefined,
        subjects: typeof body?.subjects === "string" ? body.subjects : undefined,
        gender: body?.gender === "ស្រី" ? "ស្រី" : body?.gender === "ប្រុស" ? "ប្រុស" : undefined,
        title: typeof body?.title === "string" ? body.title : undefined,
        makeAdmin: body?.makeAdmin === true,
      });
      if ("error" in result) {
        return { status: result.status, payload: { error: result.error } };
      }
      return { status: 201, payload: result };
    } catch {
      return { status: 500, payload: { error: "Failed to create teacher account" } };
    }
  }

  if (action === "admin-reset-password" && method === "POST") {
    const session = await requireActiveSession(req.headers, true, true);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    try {
      const result = await adminResetTeacherPassword(
        session.accountId,
        String(body?.accountId || ""),
        String(body?.newPassword || "")
      );
      if ("error" in result) {
        return { status: result.status, payload: { error: result.error } };
      }
      return { status: 200, payload: result, revokeAccountId: result.revokedAccountId };
    } catch {
      return { status: 500, payload: { error: "Failed to reset teacher password" } };
    }
  }

  if (action === "admin-update-role" && method === "POST") {
    const session = await requireActiveSession(req.headers, true, true);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    try {
      const result = await adminSetTeacherRole(
        session.accountId,
        String(body?.accountId || ""),
        body?.makeAdmin === true
      );
      if ("error" in result) {
        return { status: result.status, payload: { error: result.error } };
      }
      return { status: 200, payload: result };
    } catch {
      return { status: 500, payload: { error: "Failed to update account role" } };
    }
  }

  if (action === "admin-delete-user" && method === "POST") {
    const session = await requireActiveSession(req.headers, true, true);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    try {
      const result = await adminDeleteTeacherAccount(
        session.accountId,
        String(body?.accountId || "")
      );
      if ("error" in result) {
        return { status: result.status, payload: { error: result.error } };
      }
      return { status: 200, payload: result, revokeAccountId: result.deletedId };
    } catch {
      return { status: 500, payload: { error: "Failed to delete teacher account" } };
    }
  }

  return { status: 404, payload: { error: "Not Found" } };
}

export async function handleCloudSyncRoute(req: CloudRouteRequest): Promise<CloudRouteResponse> {
  const method = req.method.toUpperCase();
  const action = req.action.replace(/^\/+|\/+$/g, "");
  const body = req.body && typeof req.body === "object" ? req.body : {};

  // Helper: verify client did NOT pass a mismatched userId / accountId
  const getRequestedMismatch = (authedUserId: string, sources: Array<unknown>): boolean => {
    for (const raw of sources) {
      if (raw !== undefined && raw !== null && String(raw).trim() !== "") {
        if (normalizeKey(String(raw)) !== authedUserId) {
          return true;
        }
      }
    }
    return false;
  };

  if (action === "version" && method === "GET") {
    const session = await requireActiveSession(req.headers, false, false);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    const authedUserId = normalizeKey(session.accountId);
    if (getRequestedMismatch(authedUserId, [getQueryValue(req.query, "accountId"), getQueryValue(req.query, "userId")])) {
      return { status: 403, payload: { error: "Forbidden: cannot access another user's version metadata" } };
    }
    try {
      const meta = await loadWorkspaceVersionMeta(authedUserId);
      return {
        status: 200,
        payload: {
          ok: true,
          userId: authedUserId,
          version: meta?.version || 0,
          updatedAt: meta?.updatedAt || null,
          profileUpdatedAt: meta?.profileUpdatedAt || null,
          storageBackend: meta?.storageBackend || getActiveStorageBackend(),
        },
      };
    } catch (err: any) {
      console.error("[CloudSync API] GET /version failed:", err?.message || String(err));
      return { status: 503, payload: { error: "Failed to check Cloud version" } };
    }
  }

  if (action === "workspace" && method === "GET") {
    const session = await requireActiveSession(req.headers, false, false);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    const authedUserId = normalizeKey(session.accountId);
    if (getRequestedMismatch(authedUserId, [getQueryValue(req.query, "accountId"), getQueryValue(req.query, "userId")])) {
      return { status: 403, payload: { error: "Forbidden: cannot read another user's workspace" } };
    }
    try {
      const sinceVersionRaw = Number(getQueryValue(req.query, "sinceVersion") || 0);
      const sinceVersion = Number.isFinite(sinceVersionRaw) && sinceVersionRaw > 0 ? Math.floor(sinceVersionRaw) : 0;

      // Feather-light version check when client already has a known Cloud version
      if (sinceVersion > 0) {
        const meta = await loadWorkspaceVersionMeta(authedUserId);
        if (meta && meta.version > 0 && meta.version <= sinceVersion) {
          return {
            status: 200,
            payload: {
              ok: true,
              userId: authedUserId,
              unchanged: true,
              version: meta.version,
              updatedAt: meta.updatedAt,
              storageBackend: meta.storageBackend,
            },
          };
        }
      }

      const workspace = await loadWorkspace(authedUserId);
      return {
        status: 200,
        payload: {
          ok: true,
          userId: authedUserId,
          unchanged: false,
          workspace,
          version: workspace?.version || 0,
          updatedAt: workspace?.updatedAt || null,
          storageBackend: getActiveStorageBackend(),
        },
      };
    } catch (err: any) {
      console.error("[CloudSync API] GET /workspace failed:", err?.message || String(err));
      return { status: 503, payload: { error: "Failed to load workspace from Cloud" } };
    }
  }

  if (action === "workspace" && (method === "POST" || method === "PUT")) {
    const session = await requireActiveSession(req.headers, true, false);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    const authedUserId = normalizeKey(session.accountId);
    const { accountId, userId, teacherProfile, classes, storageDump, keyTimestamps, dataCounts, clientId } = body;
    if (
      getRequestedMismatch(authedUserId, [
        accountId,
        userId,
        teacherProfile?.id,
        getQueryValue(req.query, "accountId"),
        getQueryValue(req.query, "userId"),
      ])
    ) {
      return { status: 403, payload: { error: "Forbidden: cannot modify another user's workspace" } };
    }
    try {
      const sanitizedKeyTs: Record<string, number> = {};
      if (keyTimestamps && typeof keyTimestamps === "object") {
        for (const [k, v] of Object.entries(keyTimestamps)) {
          const num = Number(v);
          if (typeof k === "string" && k.length <= 180 && Number.isFinite(num) && num > 0) {
            sanitizedKeyTs[k] = num;
          }
        }
      }
      const enforcedProfile =
        teacherProfile && typeof teacherProfile === "object"
          ? { ...teacherProfile, id: authedUserId }
          : undefined;
      const workspace = await saveWorkspace(authedUserId, {
        teacherProfile: enforcedProfile,
        classes: Array.isArray(classes) ? classes : [],
        storageDump: storageDump && typeof storageDump === "object" ? storageDump : {},
        keyTimestamps: Object.keys(sanitizedKeyTs).length > 0 ? sanitizedKeyTs : undefined,
        dataCounts,
      });
      const originClientId = (getHeader(req.headers, "x-client-id") || String(clientId || "")).trim() || null;
      return {
        status: 200,
        payload: {
          ok: true,
          userId: authedUserId,
          workspace,
          version: workspace.version,
          dataCounts: workspace.dataCounts,
          updatedAt: workspace.updatedAt,
          storageBackend: getActiveStorageBackend(),
        },
        broadcastWorkspace: {
          accountId: authedUserId,
          workspace,
          originClientId,
        },
      };
    } catch (err: any) {
      console.error("[CloudSync API] POST/PUT /workspace failed:", err?.message || String(err));
      return { status: 503, payload: { error: "Failed to save workspace to Cloud" } };
    }
  }

  if (action === "workspace" && method === "DELETE") {
    const session = await requireActiveSession(req.headers, true, true);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    const authedUserId = normalizeKey(session.accountId);
    if (
      getRequestedMismatch(authedUserId, [
        body?.accountId,
        body?.userId,
        getQueryValue(req.query, "accountId"),
        getQueryValue(req.query, "userId"),
      ])
    ) {
      return { status: 403, payload: { error: "Forbidden: cannot delete another user's workspace" } };
    }
    try {
      await deleteUserWorkspace(authedUserId);
      return {
        status: 200,
        payload: {
          ok: true,
          userId: authedUserId,
          storageBackend: getActiveStorageBackend(),
        },
      };
    } catch (err: any) {
      console.error("[CloudSync API] DELETE /workspace failed:", err?.message || String(err));
      return { status: 503, payload: { error: "Failed to delete workspace from Cloud" } };
    }
  }

  if (action === "profile" && method === "GET") {
    const session = await requireActiveSession(req.headers, false, false);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    const authedUserId = normalizeKey(session.accountId);
    if (getRequestedMismatch(authedUserId, [getQueryValue(req.query, "accountId"), getQueryValue(req.query, "userId")])) {
      return { status: 403, payload: { error: "Forbidden: cannot read another user's profile" } };
    }
    try {
      const account = await getAccountProfileById(authedUserId);
      if (!account) {
        return { status: 404, payload: { error: "Account not found" } };
      }
      return {
        status: 200,
        payload: {
          ok: true,
          userId: authedUserId,
          account,
          storageBackend: getActiveStorageBackend(),
        },
      };
    } catch (err: any) {
      console.error("[CloudSync API] GET /profile failed:", err?.message || String(err));
      return { status: 503, payload: { error: "Failed to load profile from Cloud" } };
    }
  }

  if (action === "profile" && (method === "POST" || method === "PUT")) {
    const session = await requireActiveSession(req.headers, true, false);
    if (!session) {
      return { status: 401, payload: { error: "Unauthorized" } };
    }
    const authedUserId = normalizeKey(session.accountId);
    const { accountId, userId, profile, clientId } = body;
    if (
      getRequestedMismatch(authedUserId, [
        accountId,
        userId,
        profile?.id,
        getQueryValue(req.query, "accountId"),
        getQueryValue(req.query, "userId"),
      ])
    ) {
      return { status: 403, payload: { error: "Forbidden: cannot modify another user's profile" } };
    }
    try {
      const enforcedProfile = profile && typeof profile === "object" ? { ...profile, id: authedUserId } : {};
      const updated = await updateCloudAccountProfile(authedUserId, enforcedProfile);
      if (!updated) {
        return { status: 404, payload: { error: "Account not found" } };
      }
      const originClientId = (getHeader(req.headers, "x-client-id") || String(clientId || "")).trim() || null;
      return {
        status: 200,
        payload: {
          ok: true,
          userId: authedUserId,
          account: updated,
          storageBackend: getActiveStorageBackend(),
        },
        broadcastProfile: {
          accountId: authedUserId,
          account: updated,
          originClientId,
        },
      };
    } catch (err: any) {
      console.error("[CloudSync API] POST/PUT /profile failed:", err?.message || String(err));
      return { status: 503, payload: { error: "Failed to update profile in Cloud" } };
    }
  }

  return { status: 404, payload: { error: "Not Found" } };
}
