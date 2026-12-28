import { Client } from "@upstash/workflow";
import type { APIEvent } from "@solidjs/start/server";

const client = new Client({ baseUrl: process.env.QSTASH_URL!, token: process.env.QSTASH_TOKEN! });

export const POST = async (event: APIEvent) => {
  try {
    const { route, payload } = await event.request.json();

    const baseUrl = process.env.UPSTASH_WORKFLOW_URL || event.request.url.replace("/-call-qstash", "")
    const { workflowRunId } = await client.trigger({
      url: `${baseUrl}/${route}`,
      body: payload
    });

    return Response.json({ workflowRunId });
  } catch (error) {
    return Response.json({ error: `Error when triggering the workflow: ${error}` }, { status: 500 });
  }
};
