import { Client } from "@upstash/workflow";

const client = new Client({
  baseUrl: process.env.QSTASH_URL,
  token: process.env.QSTASH_TOKEN,
});

const baseUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : process.env.UPSTASH_WORKFLOW_URL || "http://localhost:3001"

// Anyone who can reach this endpoint can start a run. Add authentication and rate limiting in a real app.
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { workflowRunId } = await client.trigger({
      url: `${baseUrl}/api/workflow`,
      body: req.body,
    });
    res.status(200).json({ workflowRunId });
  } catch (error) {
    res.status(500).json({ error: `Error when triggering the workflow: ${error}` });
  }
}
