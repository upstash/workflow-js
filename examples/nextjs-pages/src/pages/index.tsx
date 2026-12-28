import Head from 'next/head'
import { useState } from 'react'

const routes = ['path', 'serve-many/workflowOne', 'serve-many/workflowTwo']

export default function Page() {
  const [route, setRoute] = useState('path')
  const [requestBody, setRequestBody] = useState(
    '{"date":123,"email":"my@mail.com","amount":10}',
  )
  const [loading, setLoading] = useState(false)
  const [workflowRunId, setWorkflowRunId] = useState('')
  const [error, setError] = useState('')

  const handleSend = async (event: { preventDefault: () => void }) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    setWorkflowRunId('')
    try {
      const response = await fetch('/api/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ route, payload: JSON.parse(requestBody) }),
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
    <>
      <Head>
        <title>Upstash Workflow</title>
      </Head>
      <main className="mx-auto max-w-160 px-4 py-12">
        <h1 className="text-2xl font-semibold">
          Upstash Workflow with the Next.js Pages Router
        </h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          Pick a workflow, edit the request body and start a run. Every step
          runs in its own request, so watch the server logs to follow it.
        </p>

        <form
          onSubmit={handleSend}
          className="mt-8 grid gap-4 rounded-md border border-zinc-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <label className="grid gap-1 text-sm font-medium">
            Workflow
            <select
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 font-normal dark:border-zinc-700 dark:bg-zinc-950"
              value={route}
              onChange={(event) => setRoute(event.currentTarget.value)}
            >
              {routes.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Request body (JSON)
            <textarea
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 font-mono font-normal dark:border-zinc-700 dark:bg-zinc-950"
              rows={3}
              value={requestBody}
              onChange={(event) => setRequestBody(event.currentTarget.value)}
            />
          </label>
          <button
            className="justify-self-start rounded-md bg-[#00c98d] px-3 py-2 text-sm font-medium text-zinc-900 disabled:opacity-60"
            disabled={loading}
          >
            {loading ? 'Starting...' : 'Start workflow'}
          </button>
        </form>

        {workflowRunId && (
          <p role="status" className="mt-4 text-sm break-all">
            Started run <code>{workflowRunId}</code>
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="mt-4 text-sm break-all text-red-700 dark:text-red-300"
          >
            {error}
          </p>
        )}

        <nav className="mt-8 flex flex-wrap gap-4 text-sm text-zinc-600 dark:text-zinc-400">
          <a
            className="underline underline-offset-4"
            href="https://upstash.com/docs/workflow/quickstarts/vercel-nextjs"
          >
            Docs
          </a>
          <a
            className="underline underline-offset-4"
            href="https://github.com/upstash/workflow-js/tree/main/examples/nextjs-pages"
          >
            Source code
          </a>
          <a
            className="underline underline-offset-4"
            href="https://console.upstash.com/workflow"
          >
            Workflow logs
          </a>
        </nav>
      </main>
    </>
  )
}
