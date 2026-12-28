import { Client } from "@upstash/workflow";
import type { RequestHandler } from "@sveltejs/kit";
import { json } from "@sveltejs/kit";
import { env } from '$env/dynamic/private'

const client = new Client({
  baseUrl: env.QSTASH_URL,
  token: env.QSTASH_TOKEN!
});

export const POST: RequestHandler = async ({ request }) => {
  const { route, payload } = await request.json() as { route: string, payload: unknown };

  try {
    const baseUrl = env.UPSTASH_WORKFLOW_URL || request.url.replace("/-call-qstash", "")
    const { workflowRunId } = await client.trigger({
      url: `${baseUrl}/${route}`,
      body: payload
    });

    return json({ workflowRunId });
  } catch (error) {
    return json({ error: `Error when triggering the workflow: ${error}` }, { status: 500 });
  }
};
