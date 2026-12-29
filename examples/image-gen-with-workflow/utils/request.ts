import { FetchParameters, ImageResponse } from './types'

/**
 * Creates the call parameters for the image generation endpoint.
 * 
 * If the OpenAI credentials are set, returns OpenAI info.
 * Otherwise, returns Ideogram credentials if they are set.
 * Finally, returns the mock endpoint if no env vars are set.
 * 
 * @param prompt 
 * @param requestUrl 
 * @returns 
 */
export const getFetchParameters = (
  prompt: string,
  requestUrl: string,
): FetchParameters => {
  if (process.env.OPENAI_API_KEY) {
    return {
      url: 'https://api.openai.com/v1/images/generations',
      method: 'POST',
      body: JSON.stringify({
        model: 'gpt-image-2.6-flare',
        prompt,
        size: '1024x1024',
        // a small file, because the image is returned in the response body
        quality: 'low',
        output_format: 'jpeg',
      }),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
    }
  }

  if (process.env.IDEOGRAM_API_KEY) {
    return {
      url: 'https://api.ideogram.ai/v2/image/generate/ideogram-4-5',
      method: 'POST',
      body: JSON.stringify({
        prompt,
        aspect_ratio: '1x1',
      }),
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': process.env.IDEOGRAM_API_KEY,
      },
    }
  }

  console.warn('No credential env var is set. Using placeholder.')
  const mockRoute = "mock-image-gen-endpoint"
  return {
    url: process.env.UPSTASH_WORKFLOW_URL
      ? `${process.env.UPSTASH_WORKFLOW_URL}/api/${mockRoute}`
      : `${requestUrl.split("/").slice(0,-1).join("/")}/${mockRoute}`,
    method: 'POST',
    body: JSON.stringify({
      prompt,
    }),
    headers: {
      'Content-Type': 'application/json',
    },
  }
}

/**
 * Returns the url to show the generated image with.
 *
 * Ideogram returns a url. OpenAI returns the image itself, encoded as base64.
 */
export const getImageUrl = (response: ImageResponse): string => {
  const image = response.data[0]
  return 'b64_json' in image
    ? `data:image/jpeg;base64,${image.b64_json}`
    : image.url
}
