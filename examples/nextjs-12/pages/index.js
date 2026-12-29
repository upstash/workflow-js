import Head from 'next/head'
import { useState } from 'react'

export default function Home() {
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [workflowRunId, setWorkflowRunId] = useState('')
  const [error, setError] = useState('')

  const handleSend = async (event) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    setWorkflowRunId('')
    try {
      const response = await fetch('/api/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setWorkflowRunId(data.workflowRunId)
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main>
      <Head>
        <title>Upstash Workflow with Next.js 12</title>
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <h1>Upstash Workflow with Next.js 12</h1>
      <p className="muted">
        Start a run of the <code>/api/workflow</code> endpoint. Every step runs in its own
        request, so watch the server logs to follow it.
      </p>

      <form onSubmit={handleSend}>
        <label htmlFor="message">
          Message
        </label>
        <div className="row">
          <input
            id="message"
            placeholder="hello"
            required
            value={message}
            onChange={(event) => setMessage(event.currentTarget.value)}
          />
          <button disabled={loading}>
            {loading ? 'Starting...' : 'Start workflow'}
          </button>
        </div>
      </form>

      {workflowRunId && (
        <p role="status">
          Started run <code>{workflowRunId}</code>
        </p>
      )}
      {error && (
        <p role="alert">
          {error}
        </p>
      )}
    </main>
  )
}
