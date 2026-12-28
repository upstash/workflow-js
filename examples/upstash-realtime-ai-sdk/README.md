# Realtime Chat with Durable LLM Streams

An example repository demonstrating how to use **Upstash Realtime** with the **AI SDK** and **Upstash Workflow** to create a durable chat application with human-in-the-loop functionality.

## Features

- **Durable AI Streams**: Chat conversations persist even if the browser is refreshed or closed
- **Real-time Communication**: Powered by Upstash Realtime for seamless streaming
- **Human-in-the-Loop**: Tool execution requires user approval before running
- **Modern UI**: Clean, responsive interface with dark theme
- **Weather Tool**: Example tool that demonstrates approval workflow
- **Chat History**: Persistent conversation history stored in Redis
- **Streaming Animation**: Smooth text streaming with markdown rendering

## Architecture

This application combines several powerful technologies:

- **[Upstash Realtime](https://upstash.com/docs/realtime/overall/quickstart)**: Real-time event streaming
- **[Vercel AI SDK](https://ai-sdk.dev/docs/introduction)**: Modern AI integration with React
- **[Upstash Workflow](https://upstash.com/docs/workflow/getstarted)**: Durable function execution
- **[Upstash Redis](https://upstash.com/docs/redis/overall/getstarted)**: Data persistence

## Prerequisites

Before running this application, you'll need:

1. **Node.js** (v22 or later)
2. **Bun** package manager (recommended) or npm
3. **Upstash Account**: Sign up at [upstash.com](https://console.upstash.com/)
4. **OpenAI API Key**: Get one from [platform.openai.com](https://platform.openai.com)

## Setup

Start by cloning the repository and going to the example app directory:

```bash
git clone git@github.com:upstash/workflow-js.git
cd workflow-js/examples/upstash-realtime-ai-sdk
```

### 1. Clone and Install Dependencies

```bash
bun install
```

### 2. Environment Configuration

Create a `.env.local` file in the root directory with the following variables:

```env
# Upstash Redis Configuration
UPSTASH_REDIS_REST_URL=your_redis_url
UPSTASH_REDIS_REST_TOKEN=your_redis_token

# OpenAI Configuration
OPENAI_API_KEY=your_openai_api_key

# QStash/Workflow Configuration
QSTASH_URL=http://127.0.0.1:8080
QSTASH_TOKEN=
QSTASH_CURRENT_SIGNING_KEY=
QSTASH_NEXT_SIGNING_KEY=
```

### 3. Upstash Setup

1. **Create a Redis Database**:

   - Go to [Upstash Console](https://console.upstash.com)
   - Create a new Redis database
   - Copy the REST URL and token

2. **Start a QStash Server**:
   - Run `npx @upstash/qstash-cli dev` in the terminal to start the local QStash dev server.
   - Set the credentials that it prints in your `.env.local` file

### 4. Run the Application

```bash
bun dev
```

## How It Works

### Durable Streams

The application implements durable AI streams that survive browser refreshes and network interruptions:

1. **Message Persistence**: All chat messages are stored in Redis with unique IDs
2. **Stream Recovery**: When reconnecting, the app resumes from the last message
3. **Workflow Execution**: AI generation runs in Upstash Workflow for reliability

### Human-in-the-Loop

The weather tool demonstrates the approval workflow:

1. User asks about weather
2. AI requests permission to execute the weather tool
3. User can approve or reject the tool execution
4. Only approved tools actually execute

### Real-time Communication

- Upstash Realtime allows us to stream the processes going on with the workflows on the server side
to client in realtime.
- In this example, we use realtime to stream each chunk created by aisdk to the client side,
integrated with useChat hook.

## Project Structure

```
src/
├── app/
│   ├── api/chat/route.ts      # Chat API endpoint with workflow
│   ├── api/chat/trigger/route.ts # Starts the workflow for the browser
│   ├── layout.tsx             # Root layout component
│   └── page.tsx               # Main page component
├── components/
│   ├── ai-elements/           # AI-specific UI components
│   ├── chat.tsx               # Main chat component
│   ├── providers.tsx          # React providers setup
│   └── ui/                    # Reusable UI components
└── lib/
    ├── realtime.ts            # Upstash Realtime configuration
    ├── redis.ts               # Redis client setup
    └── utils.ts               # Utility functions
```

## Key Components

### Chat Component (`src/components/chat.tsx`)

- Handles chat state management
- Implements durable stream recovery
- Manages tool approval workflows
- Provides real-time UI updates

### API Route (`src/app/api/chat/route.ts`)

- Implements Upstash Workflow for AI generation
- Handles stream reconnection
- Manages tool execution with approval
- Stores conversation history

### Realtime Setup (`src/lib/realtime.ts`)

- Configures Upstash Realtime client
- Defines event schemas

## Learn More

- [Upstash Realtime Documentation](https://upstash.com/docs/realtime/overall/quickstart)
- [Vercel AI SDK Documentation](https://ai-sdk.dev/docs/introduction)
- [Upstash Workflow Documentation](https://upstash.com/docs/workflow/getstarted)
