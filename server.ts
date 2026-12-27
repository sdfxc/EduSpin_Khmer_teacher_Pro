import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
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
  disconnectAccountSockets,
} from "./server/accountRealtimeSync.js";
import {
  handleCloudAuthRoute,
  handleCloudSyncRoute,
} from "./server/cloudAuthRoutes.js";

const app = express();
const PORT = 3000;

// Health check routes for Cloud Run deployment health checks & uptime monitors
app.get(["/api/health", "/health", "/_health", "/_ah/health", "/healthz"], (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

// Standard security headers (X-Frame-Options omitted for iframe preview compatibility)
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
  next();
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
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
  let sameHost = false;
  if (origin && host) {
    try {
      sameHost = new URL(origin).host.toLowerCase() === host;
    } catch {}
  }
  if (sameHost && origin) {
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
// CLOUDFLARE / SERVER ACCOUNT AUTHENTICATION, TURNSTILE & WORKSPACE SYNC
// =========================================================================

app.use(["/api/cloud-auth", "/api/cloud-sync"], (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  next();
});

app.all("/api/cloud-auth/:action", async (req, res) => {
  try {
    const result = await handleCloudAuthRoute({
      method: req.method,
      action: String(req.params.action || ""),
      body: req.body,
      query: req.query as Record<string, string | string[] | undefined>,
      headers: req.headers as Record<string, string | string[] | undefined>,
      ip: req.ip,
    });
    if (result.setCookie) {
      res.setHeader("Set-Cookie", result.setCookie);
    }
    if (result.revokeAccountId) {
      disconnectAccountSockets(result.revokeAccountId);
    }
    return res.status(result.status).json(result.payload);
  } catch (err: any) {
    console.error("[CloudAuth] Unhandled route error:", err?.message || String(err));
    return res.status(503).json({ error: "Cloud auth temporarily unavailable" });
  }
});

app.all("/api/cloud-sync/:action", async (req, res) => {
  try {
    const result = await handleCloudSyncRoute({
      method: req.method,
      action: String(req.params.action || ""),
      body: req.body,
      query: req.query as Record<string, string | string[] | undefined>,
      headers: req.headers as Record<string, string | string[] | undefined>,
      ip: req.ip,
    });
    if (result.setCookie) {
      res.setHeader("Set-Cookie", result.setCookie);
    }
    if (result.broadcastWorkspace) {
      broadcastWorkspaceUpdate(
        result.broadcastWorkspace.accountId,
        result.broadcastWorkspace.workspace,
        result.broadcastWorkspace.originClientId
      );
    }
    if (result.broadcastProfile) {
      broadcastProfileUpdate(
        result.broadcastProfile.accountId,
        result.broadcastProfile.account,
        result.broadcastProfile.originClientId
      );
    }
    return res.status(result.status).json(result.payload);
  } catch (err: any) {
    console.error("[CloudSync] Unhandled route error:", err?.message || String(err));
    return res.status(503).json({ error: "Cloud sync temporarily unavailable" });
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
