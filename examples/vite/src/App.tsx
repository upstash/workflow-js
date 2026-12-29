import { useEffect, useState, type FormEvent } from "react";
import type { Run } from "../server/index";

const runStates: Record<Run["state"], string> = {
  RUN_STARTED: "Running",
  RUN_SUCCESS: "Finished",
  RUN_FAILED: "Failed",
  RUN_CANCELED: "Canceled",
};

const request = async <T,>(url: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `Request failed with status ${res.status}`);
  return body;
};

export function App() {
  const [item, setItem] = useState("Coffee beans");
  const [runId, setRunId] = useState("");
  const [run, setRun] = useState<Run>();
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  // Read the state of the run every second until it ends
  useEffect(() => {
    if (!runId) return;
    let timeout: ReturnType<typeof setTimeout>;
    let stopped = false;

    const poll = async () => {
      try {
        const run = await request<Run>(`/api/runs/${runId}`);
        if (stopped) return;
        setRun(run);
        setError("");
        if (run.state !== "RUN_STARTED") return;
      } catch (error) {
        if (stopped) return;
        setError(error instanceof Error ? error.message : "Something went wrong");
      }
      timeout = setTimeout(poll, 1000);
    };
    poll();

    return () => {
      stopped = true;
      clearTimeout(timeout);
    };
  }, [runId]);

  const start = async (event: FormEvent) => {
    event.preventDefault();
    setStarting(true);
    setError("");
    try {
      const { workflowRunId } = await request<{ workflowRunId: string }>("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item }),
      });
      setRun(undefined);
      setRunId(workflowRunId);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Something went wrong");
    } finally {
      setStarting(false);
    }
  };

  return (
    <main>
      <h1>Upstash Workflow with Vite</h1>
      <p className="muted">
        The server starts a workflow with two steps and a pause between them. QStash runs every step
        in its own request.
      </p>

      <form onSubmit={start}>
        <label htmlFor="item">Item to order</label>
        <div className="row">
          <input
            id="item"
            value={item}
            maxLength={100}
            required
            onChange={(event) => setItem(event.target.value)}
          />
          <button disabled={starting}>{starting ? "Starting..." : "Start workflow"}</button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}

      <h2>Run</h2>
      {runId ? (
        <>
          <p role="status">
            {run ? runStates[run.state] : "Starting"} <code>{runId}</code>
          </p>
          <ol>
            {run?.steps.map((step, index) => (
              <li key={index}>
                <span>{step.name}</span>
                <span className={step.state === "STEP_SUCCESS" ? "badge done" : "badge"}>
                  {step.state.replace("STEP_", "").toLowerCase()}
                </span>
              </li>
            ))}
          </ol>
          {run?.result && <p>Result: {run.result}</p>}
        </>
      ) : (
        <p className="muted">Nothing started yet.</p>
      )}
    </main>
  );
}
