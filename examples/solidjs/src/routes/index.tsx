import { createSignal, For, Show } from 'solid-js'

const routes = [
  'path',
  'sleep',
  'sleepWithoutAwait',
  'northStarSimple',
  'northStar',
]

const initialRequestBody = '{"date":123,"email":"my@mail.com","amount":10}'

export default function HomePage() {
  const [route, setRoute] = createSignal('path')
  const [requestBody, setRequestBody] = createSignal(initialRequestBody)
  const [loading, setLoading] = createSignal(false)
  const [workflowRunId, setWorkflowRunId] = createSignal('')
  const [error, setError] = createSignal('')

  const handleSend = async (event: SubmitEvent) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    setWorkflowRunId('')
    try {
      const response = await fetch('/-call-qstash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route: route(),
          payload: JSON.parse(requestBody()),
        }),
      })
      const data = await response.json()
      if (!response.ok)
        throw new Error(
          data.error ?? `Request failed with status ${response.status}`,
        )
      setWorkflowRunId(data.workflowRunId)
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main class="mx-auto max-w-160 px-4 py-12">
      <h1 class="text-2xl font-semibold">Upstash Workflow with SolidStart</h1>
      <p class="mt-2 text-zinc-600 dark:text-zinc-400">
        Pick a workflow, edit the request body and start a run. Every step runs
        in its own request, so watch the server logs to follow it.
      </p>

      <form
        onSubmit={handleSend}
        class="mt-8 grid gap-4 rounded-md border border-zinc-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <label class="grid gap-1 text-sm font-medium">
          Workflow
          <select
            class="rounded-md border border-zinc-300 bg-white px-3 py-2 font-normal dark:border-zinc-700 dark:bg-zinc-950"
            value={route()}
            onChange={(event) => setRoute(event.currentTarget.value)}
          >
            <For each={routes}>
              {(name) => <option value={name}>{name}</option>}
            </For>
          </select>
        </label>
        <label class="grid gap-1 text-sm font-medium">
          Request body (JSON)
          <textarea
            class="rounded-md border border-zinc-300 bg-white px-3 py-2 font-mono font-normal dark:border-zinc-700 dark:bg-zinc-950"
            rows={3}
            onInput={(event) => setRequestBody(event.currentTarget.value)}
          >
            {initialRequestBody}
          </textarea>
        </label>
        <button
          class="justify-self-start rounded-md bg-[#00c98d] px-3 py-2 text-sm font-medium text-zinc-900 disabled:opacity-60"
          disabled={loading()}
        >
          {loading() ? 'Starting...' : 'Start workflow'}
        </button>
      </form>

      <Show when={workflowRunId()}>
        <p role="status" class="mt-4 text-sm break-all">
          Started run <code>{workflowRunId()}</code>
        </p>
      </Show>
      <Show when={error()}>
        <p
          role="alert"
          class="mt-4 text-sm break-all text-red-700 dark:text-red-300"
        >
          {error()}
        </p>
      </Show>

      <nav class="mt-8 flex flex-wrap gap-4 text-sm text-zinc-600 dark:text-zinc-400">
        <a
          class="underline underline-offset-4"
          href="https://upstash.com/docs/workflow/quickstarts/solidjs"
        >
          Docs
        </a>
        <a
          class="underline underline-offset-4"
          href="https://github.com/upstash/workflow-js/tree/main/examples/solidjs"
        >
          Source code
        </a>
        <a
          class="underline underline-offset-4"
          href="https://console.upstash.com/workflow"
        >
          Workflow logs
        </a>
      </nav>
    </main>
  )
}
