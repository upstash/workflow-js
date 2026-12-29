import { Client } from "@upstash/workflow";

const client = new Client({
  baseUrl: process.env.QSTASH_URL,
  token: process.env.QSTASH_TOKEN!,
});

// The browser calls this route instead of the workflow in /api/chat, because workflows
// only accept requests signed by QStash when the signing keys are set.
// Anyone who can reach this endpoint can start a run. Add authentication and rate limiting in a real app.
export const POST = async (request: Request) => {
  const baseUrl = process.env.UPSTASH_WORKFLOW_URL || new URL(request.url).origin;

  const { workflowRunId } = await client.trigger({
    url: `${baseUrl}/api/chat`,
    body: await request.json(),
  });

  return Response.json({ workflowRunId });
};
