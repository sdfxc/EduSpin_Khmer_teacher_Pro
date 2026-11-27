import { handleGenerateLessonArticle } from "../server/aiHandlers.js";

export const config = {
  maxDuration: 60,
};

function parseRequestBody(body: any): any {
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body || {};
}

export default async function handler(req: any, res: any) {
  try {
    if (req.method === "OPTIONS") {
      res.status(200).end();
      return;
    }
    if (req.method !== "POST") {
      res.status(405).json({ error: "Method Not Allowed" });
      return;
    }
    const result = await handleGenerateLessonArticle(parseRequestBody(req.body));
    res.status(result.status).json(result.payload);
  } catch (err: any) {
    console.error("Vercel /api/generate-lesson-article error:", err);
    res.status(500).json({
      error: err?.message || "មានបញ្ហាម៉ាស៊ីនមេក្នុងការបង្កើតអត្ថបទមេរៀន AI (HTTP 500)",
    });
  }
}
