<script lang="ts">
  const routes = [
    'path',
    'sleep',
    'sleepWithoutAwait',
    'northStarSimple',
    'northStar',
    'serve-many/workflowOne',
    'serve-many/workflowTwo',
  ]

  let route = $state('path')
  let requestBody = $state('{"date":123,"email":"my@mail.com","amount":10}')
  let loading = $state(false)
  let workflowRunId = $state('')
  let errorMessage = $state('')

  const handleSend = async (event: SubmitEvent) => {
    event.preventDefault()
    loading = true
    errorMessage = ''
    workflowRunId = ''
    try {
      const response = await fetch('/-call-qstash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ route, payload: JSON.parse(requestBody) }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? `Request failed with status ${response.status}`)
      workflowRunId = data.workflowRunId
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error)
    } finally {
      loading = false
    }
  }
</script>

<svelte:head>
  <title>Upstash Workflow</title>
</svelte:head>

<main class="mx-auto max-w-160 px-4 py-12">
  <h1 class="text-2xl font-semibold">Upstash Workflow with SvelteKit</h1>
  <p class="mt-2 text-zinc-600 dark:text-zinc-400">
    Pick a workflow, edit the request body and start a run. Every step runs in its own request, so
    watch the server logs to follow it.
  </p>

  <form onsubmit={handleSend} class="mt-8 grid gap-4 rounded-md border border-zinc-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
    <label class="grid gap-1 text-sm font-medium">
      Workflow
      <select bind:value={route} class="rounded-md border border-zinc-300 bg-white px-3 py-2 font-normal dark:border-zinc-700 dark:bg-zinc-950">
        {#each routes as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
    </label>
    <label class="grid gap-1 text-sm font-medium">
      Request body (JSON)
      <textarea bind:value={requestBody} rows="3" class="rounded-md border border-zinc-300 bg-white px-3 py-2 font-normal dark:border-zinc-700 dark:bg-zinc-950 font-mono"></textarea>
    </label>
    <button disabled={loading} class="justify-self-start rounded-md bg-[#00c98d] px-3 py-2 text-sm font-medium text-zinc-900 disabled:opacity-60">
      {loading ? 'Starting...' : 'Start workflow'}
    </button>
  </form>

  {#if workflowRunId}
    <p role="status" class="mt-4 text-sm break-all">Started run <code>{workflowRunId}</code></p>
  {/if}
  {#if errorMessage}
    <p role="alert" class="mt-4 text-sm break-all text-red-700 dark:text-red-300">{errorMessage}</p>
  {/if}

  <nav class="mt-8 flex flex-wrap gap-4 text-sm text-zinc-600 dark:text-zinc-400">
    <a class="underline underline-offset-4" href="https://upstash.com/docs/workflow/quickstarts/svelte">
      Docs
    </a>
    <a class="underline underline-offset-4" href="https://github.com/upstash/workflow-js/tree/main/examples/sveltekit">
      Source code
    </a>
    <a class="underline underline-offset-4" href="https://console.upstash.com/workflow">
      Workflow logs
    </a>
  </nav>
</main>
