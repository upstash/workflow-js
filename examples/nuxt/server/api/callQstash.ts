import { Client } from "@upstash/workflow";
import { defineEventHandler, getRequestURL, readBody, setResponseStatus } from "h3";

const client = new Client({ baseUrl: process.env.QSTASH_URL!, token: process.env.QSTASH_TOKEN! });

// Anyone who can reach this endpoint can start a run. Add authentication and rate limiting in a real app.
export default defineEventHandler(async (event) => {
  const { route, payload } = await readBody<{ route: string, payload: unknown }>(event);

  try {
    const baseUrl = process.env.UPSTASH_WORKFLOW_URL || getRequestURL(event, { xForwardedProto: true }).origin

    const { workflowRunId } = await client.trigger({
      url: `${baseUrl}/api/${route}`,
      body: payload,
    });

    return { workflowRunId };
  } catch (error) {
    setResponseStatus(event, 500);
    return { error: `Error when triggering the workflow: ${error}` };
  }
});
