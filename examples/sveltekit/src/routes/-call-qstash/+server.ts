import { Client } from "@upstash/workflow";
import type { RequestHandler } from "@sveltejs/kit";
import { json } from "@sveltejs/kit";
import { env } from '$env/dynamic/private'

const client = new Client({
  baseUrl: env.QSTASH_URL,
  token: env.QSTASH_TOKEN!
});

// Anyone who can reach this endpoint can start a run. Add authentication and rate limiting in a real app.
export const POST: RequestHandler = async ({ request }) => {
  const { route, payload } = await request.json() as { route: string, payload: unknown };

  try {
    const baseUrl = env.UPSTASH_WORKFLOW_URL || request.url.replace("/-call-qstash", "")
    const { workflowRunId } = await client.trigger({
      url: `${baseUrl}/${route}`,
      body: payload,
      // SvelteKit drops the body of requests without a content type. This one is
      // forwarded to every step, which `context.invoke` in serve-many needs.
      headers: { "content-type": "application/json" }
    });

    return json({ workflowRunId });
  } catch (error) {
    return json({ error: `Error when triggering the workflow: ${error}` }, { status: 500 });
  }
};
