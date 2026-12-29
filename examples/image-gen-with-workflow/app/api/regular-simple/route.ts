import { NextRequest, NextResponse } from 'next/server'
import { IdeogramResponse } from 'utils/types'

export const POST = async (request: NextRequest) => {
  // get prompt from request
  const params = await request.json()
  const prompt = params.prompt as string

  // make the fetch request
  const response = await fetch('https://api.ideogram.ai/v2/image/generate/ideogram-4-5', {
    method: 'POST',
    body: JSON.stringify({
      prompt,
      aspect_ratio: '1x1',
    }),
    headers: {
      'Content-Type': 'application/json',
      'Api-Key': process.env.IDEOGRAM_API_KEY!,
    },
  })

  // get the image url
  const payload = (await response.json()) as IdeogramResponse
  const url = payload.data[0].url

  return new NextResponse(JSON.stringify({ url }), { status: 200 })
}
