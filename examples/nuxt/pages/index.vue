<script setup lang="ts">
const routes = [
  'path',
  'sleep',
  'sleepWithoutAwait',
  'northStarSimple',
  'northStar',
  'serve-many/workflowOne',
  'serve-many/workflowTwo',
]

const route = ref('path')
const requestBody = ref('{"date":123,"email":"my@mail.com","amount":10}')
const loading = ref(false)
const workflowRunId = ref('')
const errorMessage = ref('')

useHead({ title: 'Upstash Workflow' })

const handleSend = async () => {
  loading.value = true
  errorMessage.value = ''
  workflowRunId.value = ''
  try {
    const response = await fetch('/api/callQstash', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ route: route.value, payload: JSON.parse(requestBody.value) }),
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error ?? `Request failed with status ${response.status}`)
    workflowRunId.value = data.workflowRunId
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="mx-auto max-w-160 px-4 py-12">
    <h1 class="text-2xl font-semibold">Upstash Workflow with Nuxt</h1>
    <p class="mt-2 text-zinc-600 dark:text-zinc-400">
      Pick a workflow, edit the request body and start a run. Every step runs in
      its own request, so watch the server logs to follow it.
    </p>

    <form class="mt-8 grid gap-4 rounded-md border border-zinc-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900" @submit.prevent="handleSend">
      <label class="grid gap-1 text-sm font-medium">
        Workflow
        <select v-model="route" class="rounded-md border border-zinc-300 bg-white px-3 py-2 font-normal dark:border-zinc-700 dark:bg-zinc-950">
          <option v-for="name in routes" :key="name" :value="name">{{ name }}</option>
        </select>
      </label>
      <label class="grid gap-1 text-sm font-medium">
        Request body (JSON)
        <textarea v-model="requestBody" rows="3" class="rounded-md border border-zinc-300 bg-white px-3 py-2 font-normal dark:border-zinc-700 dark:bg-zinc-950 font-mono" />
      </label>
      <button :disabled="loading" class="justify-self-start rounded-md bg-[#00c98d] px-3 py-2 text-sm font-medium text-zinc-900 disabled:opacity-60">
        {{ loading ? 'Starting...' : 'Start workflow' }}
      </button>
    </form>

    <p v-if="workflowRunId" role="status" class="mt-4 text-sm break-all">
      Started run <code>{{ workflowRunId }}</code>
    </p>
    <p v-if="errorMessage" role="alert" class="mt-4 text-sm break-all text-red-700 dark:text-red-300">{{ errorMessage }}</p>

    <nav class="mt-8 flex flex-wrap gap-4 text-sm text-zinc-600 dark:text-zinc-400">
      <a class="underline underline-offset-4" href="https://upstash.com/docs/workflow/quickstarts/nuxt">
        Docs
      </a>
      <a class="underline underline-offset-4" href="https://github.com/upstash/workflow-js/tree/main/examples/nuxt">
        Source code
      </a>
      <a class="underline underline-offset-4" href="https://console.upstash.com/workflow">
        Workflow logs
      </a>
    </nav>
  </main>
</template>
