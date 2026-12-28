import { Hono } from "hono";
import { serve, WorkflowBindings } from "@upstash/workflow/hono";
import { landingPage } from "./page";
import { Client } from "@upstash/workflow";
import { Redis } from "@upstash/redis/cloudflare";

const app = new Hono<{ Bindings: WorkflowBindings }>();

app.get("/", (c) => {
  return c.html(landingPage);
});

// the form on the landing page posts to this route
// Anyone who can reach this endpoint can start a run. Add authentication and rate limiting in a real app.
app.post("/trigger", async (c) => {
  try {
    const client = new Client({
      baseUrl: c.env.QSTASH_URL,
      token: c.env.QSTASH_TOKEN,
    });
    const baseUrl = c.env.UPSTASH_WORKFLOW_URL || new URL(c.req.url).origin;

    const { workflowRunId } = await client.trigger({
      url: `${baseUrl}/workflow`,
      body: await c.req.json(),
    });
    return c.json({ workflowRunId });
  } catch (error) {
    return c.json({ error: `Error when triggering the workflow: ${error}` }, 500);
  }
});

const someWork = (input: string) => {
  return `processed '${JSON.stringify(input)}'`;
};

app.post(
  "/workflow",
  serve<{ text: string }>(
    async (context) => {
      const input = context.requestPayload.text;
      const result1 = await context.run("step1", async () => {
        const output = someWork(input);
        console.log("step 1 input", input, "output", output);
        return output;
      });

      await context.run("step2", async () => {
        const output = someWork(result1);
        console.log("step 2 input", result1, "output", output);
      });
    },
  ),
);

/**
 * endpoint for the ci tests
 */
app.post(
  "/ci",
  serve(
    async (context) => {
      const input = context.requestPayload
      const result1 = await context.run("step1", async () => {
        const output = `step 1 input: '${input}', type: '${typeof input}', stringified input: '${JSON.stringify(input)}'`
        return output
      });

      await context.sleep("sleep", 1);
      
      const secret = context.headers.get("secret-header")
      if (!secret) {
        console.error("secret not found");
        throw new Error("secret not found. can't end the CI workflow")
      } else {
        // @ts-expect-error env isn't typed
        const redis = Redis.fromEnv(context.env)
        await redis.set<RedisEntry>(
          `ci-cf-ran-${secret}`,
          {
            secret,
            result: result1
          },
          { ex: 30 }
        )
      }
    },
  )
);

export type RedisEntry = {
  secret: string,
  result: unknown
}

export default app;
