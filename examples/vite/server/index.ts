import { serve as listen } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Client } from "@upstash/workflow";
import { serve } from "@upstash/workflow/hono";
import { Hono } from "hono";

// With the signing keys set, the workflow endpoint only accepts requests from QStash
for (const name of ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY"]) {
  if (!process.env[name]) {
    console.error(`${name} is missing. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
}

const port = Number(process.env.PORT ?? 3001);
const workflowUrl = new URL("/api/workflow", process.env.PUBLIC_URL ?? `http://localhost:${port}`)
  .href;

// The credentials stay on the server. They never reach the browser.
const client = new Client({
  baseUrl: process.env.QSTASH_URL || undefined,
  token: process.env.QSTASH_TOKEN!,
});

export type Run = {
  state: "RUN_STARTED" | "RUN_SUCCESS" | "RUN_FAILED" | "RUN_CANCELED";
  steps: { name: string; state: string }[];
  result?: string;
};

const app = new Hono();

// Called by QStash, once for every step
app.post(
  "/api/workflow",
  serve<{ item: string }>(
    async (context) => {
      const { item } = context.requestPayload;

      const orderId = await context.run("create-order", () => {
        console.log(`Creating an order for "${item}"`);
        return crypto.randomUUID().slice(0, 8);
      });

      // The server does no work and can even restart while the workflow sleeps
      await context.sleep("wait-for-shipping", 3);

      return await context.run("send-confirmation", () => {
        console.log(`Order ${orderId} has shipped`);
        return `Order ${orderId} with "${item}" has shipped`;
      });
    },
    { url: workflowUrl }
  )
);

// Called by the browser to start a run. Anyone who can reach this endpoint can do so,
// so add authentication and rate limiting in a real app.
app.post("/api/runs", async (c) => {
  const { item } = await c.req.json<{ item?: unknown }>().catch(() => ({ item: undefined }));
  if (typeof item !== "string" || !item.trim() || item.length > 100) {
    return c.json({ error: "item must have 1 to 100 characters" }, 400);
  }

  try {
    const { workflowRunId } = await client.trigger({ url: workflowUrl, body: { item } });
    return c.json({ workflowRunId });
  } catch (error) {
    console.error("Trigger failed:", error);
    return c.json({ error: "Could not start the workflow, see the server logs" }, 502);
  }
});

// Called by the browser to follow a run
app.get("/api/runs/:id", async (c) => {
  try {
    const { runs } = await client.logs({ filter: { workflowRunId: c.req.param("id") } });
    // The logs of a new run can take a moment to appear
    if (!runs[0]) return c.json({ state: "RUN_STARTED", steps: [] } satisfies Run);

    const { workflowState, steps, workflowRunResponse } = runs[0];
    return c.json({
      state: workflowState,
      steps: steps
        .flatMap((group): { stepName?: string; state: string }[] => group.steps)
        .map((step) => ({ name: step.stepName ?? "next step", state: step.state })),
      result: workflowRunResponse && JSON.parse(workflowRunResponse),
    } satisfies Run);
  } catch (error) {
    console.error("Reading the logs failed:", error);
    return c.json({ error: "Could not read the run, see the server logs" }, 502);
  }
});

// The built frontend, only there after `npm run build`
app.use(serveStatic({ root: "./dist" }));

const server = listen({ fetch: app.fetch, port }, () => {
  console.log(`Server listening on http://localhost:${port}, QStash calls ${workflowUrl}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
