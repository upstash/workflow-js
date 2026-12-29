import { WorkflowDemo } from "@/components/workflow-demo";

export default function Home() {
  return (
    <main className="mx-auto max-w-160 px-4 py-12">
      <h1 className="text-2xl font-semibold">Upstash Workflow with Realtime</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Start a workflow and watch its steps arrive as they finish. Each step emits an event with{" "}
        <a className="underline underline-offset-4" href="https://upstash.com/docs/realtime/overall/quickstart">
          Upstash Realtime
        </a>
        .
      </p>

      <WorkflowDemo workflowType="basic" title="Basic workflow">
        Runs a few steps in order.
      </WorkflowDemo>

      <WorkflowDemo workflowType="human-in-loop" title="Human in the loop">
        Pauses at <code>context.waitForEvent</code> until you approve or reject.
      </WorkflowDemo>
    </main>
  );
}
