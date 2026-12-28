import { PROMPTS } from "./constants"

export type CallInfo = {
  duration: number
  result: string
  functionTime: number
}

export type RedisEntry = {
  time: number
  url: string
}

export type FetchParameters = {
  url: string
  method: 'POST'
  body: string
  headers: Record<string, string>
}

export type IdeogramResponse = {
  created: string
  data: Array<{
    prompt: string
    url: string
  }>
}

export type OpenAIResponse = {
  created: number
  data: Array<{
    b64_json: string
  }>
}

export type ImageResponse = IdeogramResponse | OpenAIResponse

export type CallPayload = {
  promptIndex: number  
}

export type Prompt = typeof PROMPTS[number]