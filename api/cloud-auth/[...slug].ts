import { handleCloudAuthRoute } from "../../server/cloudAuthRoutes.js";

export const config = {
  maxDuration: 30,
};

function parseRequestBody(body: any): any {
  if (Buffer.isBuffer(body)) {
    const text = body.toString("utf8").trim();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return {};
    }
  }
  if (typeof body === "string") {
    const text = body.trim();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return {};
    }
  }
  return body && typeof body === "object" ? body : {};
}

function extractActionFromRequest(req: any, prefix: string): string {
  const slug = req.query?.slug;
  if (Array.isArray(slug) && slug.length > 0) {
    return slug.map((s) => String(s)).join("/");
  }
  if (typeof slug === "string" && slug.trim()) {
    return slug.trim();
  }
  const rawUrl = String(req.url || "");
  const pathname = rawUrl.split("?")[0] || "";
  if (pathname.startsWith(prefix)) {
    return pathname.slice(prefix.length).replace(/^\/+|\/+$/g, "");
  }
  return "";
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  try {
    const action = extractActionFromRequest(req, "/api/cloud-auth/");
    const result = await handleCloudAuthRoute({
      method: String(req.method || "GET"),
      action,
      body: parseRequestBody(req.body),
      query: req.query || {},
      headers: req.headers || {},
      ip: req.socket?.remoteAddress,
    });

    if (result.setCookie) {
      res.setHeader("Set-Cookie", result.setCookie);
    }
    res.status(result.status).json(result.payload);
  } catch (err: any) {
    console.error("Vercel /api/cloud-auth error:", err);
    res.status(500).json({ error: "Authentication service error" });
  }
}
