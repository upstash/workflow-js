export const landingPage = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Upstash Workflow with Hono</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: light-dark(#fafafa, #111113);
      --card: light-dark(#fff, #18181b);
      --text: light-dark(#18181b, #f4f4f5);
      --muted: light-dark(#52525b, #a1a1aa);
      --border: light-dark(#d4d4d8, #3f3f46);
      --error: light-dark(#b91c1c, #fca5a5);
      --accent: #00c98d;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font: 16px/1.5 system-ui, sans-serif;
    }

    main {
      max-width: 640px;
      margin: 0 auto;
      padding: 48px 16px;
    }

    h1 {
      margin: 0;
      font-size: 24px;
    }

    .muted {
      margin: 4px 0 24px;
      color: var(--muted);
    }

    a {
      color: inherit;
    }

    code {
      overflow-wrap: anywhere;
    }

    label {
      display: block;
      margin-bottom: 4px;
      font-size: 14px;
      font-weight: 500;
    }

    .row {
      display: flex;
      gap: 8px;
    }

    input {
      flex: 1;
      min-width: 0;
    }

    input,
    button {
      padding: 8px 12px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--card);
      color: inherit;
      font: inherit;
    }

    button {
      border-color: var(--accent);
      background: var(--accent);
      color: #18181b;
      font-weight: 500;
      cursor: pointer;
    }

    button:disabled {
      opacity: 0.6;
      cursor: default;
    }

    :focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    [role="alert"] {
      color: var(--error);
    }
  </style>
</head>
<body>
  <main>
    <h1>Upstash Workflow with Hono</h1>
    <p class="muted">Start a run of the <code>/workflow</code> endpoint. Every step runs in its own request, so watch the server logs to follow it.</p>

    <form id="workflowForm">
      <label for="inputText">Text to process</label>
      <div class="row">
        <input id="inputText" name="text" placeholder="hello" required>
        <button id="submitBtn">Start workflow</button>
      </div>
    </form>
    <p id="result" role="status"></p>
    <p id="error" role="alert"></p>
  </main>

  <script>
    const button = document.getElementById('submitBtn');
    const result = document.getElementById('result');
    const error = document.getElementById('error');

    document.getElementById('workflowForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      button.disabled = true;
      result.textContent = '';
      error.textContent = '';

      try {
        const response = await fetch('/trigger', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: event.target.text.value })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        result.textContent = 'Started run ' + data.workflowRunId;
      } catch (err) {
        error.textContent = err.message;
      } finally {
        button.disabled = false;
      }
    });
  </script>
</body>
</html>
`;
