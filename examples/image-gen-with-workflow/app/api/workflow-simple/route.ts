import { serve } from '@upstash/workflow/nextjs'
import { Redis } from '@upstash/redis'
import { IdeogramResponse } from 'utils/types'

const redis = Redis.fromEnv()

export const { POST } = serve<{ prompt: string }>(async (context) => {
  // get prompt from request
  const { prompt } = context.requestPayload

  // make the call to Ideogram through QStash
  const { body: result } = await context.call(
    'call image generation API',
    {
      url: 'https://api.ideogram.ai/v2/image/generate/ideogram-4-5',
      method: 'POST',
      body: JSON.stringify({
        prompt,
        aspect_ratio: '1x1',
      }),
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': process.env.IDEOGRAM_API_KEY!,
      },
    }
  ) as { body: IdeogramResponse };

  // save the image url in redis
  // so that UI can access it
  await context.run('save results in redis', async () => {
    await redis.set<string>(
      context.headers.get('callKey')!,
      result.data[0].url,
      { ex: 120 }, // expire in 120 seconds
    )
  })
})
