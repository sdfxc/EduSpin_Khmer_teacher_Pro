import { handleGenerateLessonArticle } from "../server/aiHandlers";

export const config = {
  maxDuration: 60,
};

export default async function handler(req: any, res: any) {
  if (req.method === "OPTIONS") {
    res.status(200).end();
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method Not Allowed" });
    return;
  }
  const result = await handleGenerateLessonArticle(req.body);
  res.status(result.status).json(result.payload);
}
