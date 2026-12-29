"use client";

import { useWorkflowWithRealtime } from "@/hooks/useWorkflowWithRealtime";
import type { ReactNode } from "react";

const primaryButton =
  "rounded-md bg-[#00c98d] px-3 py-2 text-sm font-medium text-zinc-900 disabled:opacity-60";
const secondaryButton =
  "rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium dark:border-zinc-700";

export function WorkflowDemo({
  workflowType,
  title,
  children,
}: {
  workflowType: "basic" | "human-in-loop";
  title: string;
  children: ReactNode;
}) {
  const {
    trigger,
    continueWorkflow,
    reset,
    isTriggering,
    workflowRunId,
    steps,
    waitingState,
    isRunFinished,
    error,
  } = useWorkflowWithRealtime({ workflowType });

  return (
    <section className="mt-8 rounded-md border border-zinc-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{children}</p>

      <div className="mt-4 flex gap-2">
        <button onClick={trigger} disabled={isTriggering} className={primaryButton}>
          {isTriggering ? "Starting..." : "Start workflow"}
        </button>
        {workflowRunId && (
          <button onClick={reset} className={secondaryButton}>
            Reset
          </button>
        )}
      </div>

      {workflowRunId && (
        <p role="status" className="mt-4 text-sm break-all">
          Run <code>{workflowRunId}</code>:{" "}
          {isRunFinished ? "finished" : waitingState ? "waiting for input" : "running"}
        </p>
      )}

      {steps.length > 0 && (
        <ol className="mt-4 divide-y divide-zinc-200 border-t border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
          {steps.map((step) => (
            <li key={step.stepName} className="py-2">
              <span className="font-medium">{step.stepName}</span>
              <code className="mt-1 block text-xs break-all text-zinc-600 dark:text-zinc-400">
                {JSON.stringify(step.result)}
              </code>
            </li>
          ))}
        </ol>
      )}

      {waitingState && (
        <div className="mt-4 rounded-md border border-zinc-300 p-3 text-sm dark:border-zinc-700">
          <p>{waitingState.message}</p>
          <div className="mt-3 flex gap-2">
            <button onClick={() => continueWorkflow({ approved: true })} className={primaryButton}>
              Approve
            </button>
            <button
              onClick={() => continueWorkflow({ approved: false })}
              className={secondaryButton}
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm break-all text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
