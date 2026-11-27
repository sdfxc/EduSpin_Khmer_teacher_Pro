import express from "express";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";
import {
  handleGenerateQuestions,
  handleGenerateLessonPlan,
  handleGenerateLessonArticle,
} from "./server/aiHandlers.js";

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
