import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { Client } from '@upstash/workflow'
import { useState } from 'react'

// runs on the server, so the QStash token is not sent to the browser
// Anyone who can reach it can start a run. Add authentication and rate limiting in a real app.
const triggerWorkflow = createServerFn({ method: 'POST' })
  .validator((message: string) => message)
  .handler(async ({ data: message }) => {
    const client = new Client({
      baseUrl: process.env.QSTASH_URL,
      token: process.env.QSTASH_TOKEN!,
    })
    const baseUrl =
      process.env.UPSTASH_WORKFLOW_URL || new URL(getRequest().url).origin

    return client.trigger({
      url: `${baseUrl}/demo/api/single-workflow`,
      body: message,
    })
  })

export const Route = createFileRoute('/')({
  component: App,
})

function App() {
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [workflowRunId, setWorkflowRunId] = useState('')
  const [error, setError] = useState('')

  const handleSend = async (event: { preventDefault: () => void }) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    setWorkflowRunId('')
    try {
      const run = await triggerWorkflow({ data: message })
      setWorkflowRunId(run.workflowRunId)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto max-w-160 px-4 py-12">
      <h1 className="text-2xl font-semibold">Upstash Workflow with TanStack Start</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Start a run of the <code>/demo/api/single-workflow</code> endpoint. Every step runs in its own
        request, so watch the server logs to follow it.
      </p>

      <form onSubmit={handleSend} className="mt-8">
        <label htmlFor="message" className="text-sm font-medium">
          Message
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="message"
            placeholder="hello"
            required
            value={message}
            onChange={(event) => setMessage(event.currentTarget.value)}
            className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
          />
          <button disabled={loading} className="rounded-md bg-[#00c98d] px-3 py-2 text-sm font-medium text-zinc-900 disabled:opacity-60">
            {loading ? 'Starting...' : 'Start workflow'}
          </button>
        </div>
      </form>

      {workflowRunId && (
        <p role="status" className="mt-4 text-sm break-all">
          Started run <code>{workflowRunId}</code>
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm break-all text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </main>
  )
}
