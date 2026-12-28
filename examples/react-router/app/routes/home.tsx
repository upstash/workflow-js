import { Client } from '@upstash/workflow'
import { Form, useNavigation } from 'react-router'
import type { Route } from './+types/home'

export function meta() {
  return [{ title: 'Upstash Workflow with React Router' }]
}

// runs on the server, so the QStash token is not sent to the browser
// Anyone who can reach this endpoint can start a run. Add authentication and rate limiting in a real app.
export async function action({ request }: Route.ActionArgs) {
  const message = (await request.formData()).get('message')
  const baseUrl = process.env.UPSTASH_WORKFLOW_URL || new URL(request.url).origin

  try {
    const client = new Client({
      baseUrl: process.env.QSTASH_URL,
      token: process.env.QSTASH_TOKEN!,
    })
    const { workflowRunId } = await client.trigger({
      url: `${baseUrl}/workflow`,
      body: { message },
    })
    return { workflowRunId }
  } catch (error) {
    return { error: `Error when triggering the workflow: ${error}` }
  }
}

export default function Home({ actionData }: Route.ComponentProps) {
  const loading = useNavigation().state === 'submitting'

  return (
    <main className="mx-auto max-w-160 px-4 py-12">
      <h1 className="text-2xl font-semibold">Upstash Workflow with React Router</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Start a run of the <code>/workflow</code> endpoint. Every step runs in its own
        request, so watch the server logs to follow it.
      </p>

      <Form method="post" className="mt-8">
        <label htmlFor="message" className="text-sm font-medium">
          Message
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="message"
            placeholder="hello"
            required
            name="message"
            className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
          />
          <button disabled={loading} className="rounded-md bg-[#00c98d] px-3 py-2 text-sm font-medium text-zinc-900 disabled:opacity-60">
            {loading ? 'Starting...' : 'Start workflow'}
          </button>
        </div>
      </Form>

      {actionData?.workflowRunId && (
        <p role="status" className="mt-4 text-sm break-all">
          Started run <code>{actionData.workflowRunId}</code>
        </p>
      )}
      {actionData?.error && (
        <p role="alert" className="mt-4 text-sm break-all text-red-700 dark:text-red-300">
          {actionData.error}
        </p>
      )}
    </main>
  )
}
