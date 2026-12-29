import type { NextApiRequest, NextApiResponse } from "next";
import { Client } from "@upstash/workflow";

const client = new Client({
  baseUrl: process.env.QSTASH_URL,
  token: process.env.QSTASH_TOKEN!,
});

/**
 * Starts a run of the given workflow. The page calls this endpoint instead of the
 * workflow, because workflows only accept requests signed by QStash.
 *
 * Anyone who can reach this endpoint can start a run. Add authentication and rate limiting in a real app.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { route, payload } = req.body as { route: string; payload: unknown };
  const protocol = req.headers["x-forwarded-proto"] ?? "http";
  const baseUrl = process.env.UPSTASH_WORKFLOW_URL || `${protocol}://${req.headers.host}`;

  try {
    const { workflowRunId } = await client.trigger({
      url: `${baseUrl}/api/${route}`,
      body: payload,
    });
    res.status(200).json({ workflowRunId });
  } catch (error) {
    res.status(500).json({ error: `Error when triggering the workflow: ${error}` });
  }
}
