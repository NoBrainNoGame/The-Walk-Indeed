/**
 * Server route for Jev (the decision AI): keeps the subscription key on
 * the server. Set JEV_API_URL and JEV_API_KEY in the Vercel project; the
 * request and response shapes below must match Jev's API.
 */
export default async function handler(request: Request): Promise<Response> {
  const url = process.env.JEV_API_URL
  const key = process.env.JEV_API_KEY
  if (!url || !key)
    return new Response("Jev is not configured", { status: 503 })
  if (request.method !== "POST") return new Response(null, { status: 405 })
  const body = await request.text()
  if (body.length > 20_000) return new Response(null, { status: 413 })
  const answer = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
    },
    body,
  })
  if (!answer.ok) return new Response(null, { status: 502 })
  const data = (await answer.json()) as Record<string, unknown>
  const probability = Number(
    data.probability ?? data.chance ?? data.score ?? data.confidence,
  )
  if (!Number.isFinite(probability)) {
    const text = data.text ?? data.output ?? data.content ?? data.answer
    return Response.json({ text: typeof text === "string" ? text : "" })
  }
  return Response.json({
    probability: probability > 1 ? probability / 100 : probability,
    reason: data.reason ?? data.explanation ?? "",
  })
}

export const config = { runtime: "edge" }
