import { env, pipeline } from "@huggingface/transformers"
import ortFactory from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url"
import ortBinary from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url"

type Message =
  | { type: "load"; model: string }
  | {
      type: "generate"
      id: number
      system: string
      user: string
      maxTokens: number
    }

type ChatMessage = { role: string; content: string }
type Generate = (
  messages: ChatMessage[],
  options: Record<string, unknown>,
) => Promise<{ generated_text: ChatMessage[] | string }[]>

env.allowLocalModels = false
const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown } }
if (onnx.wasm) onnx.wasm.wasmPaths = { mjs: ortFactory, wasm: ortBinary }

let generate: Generate | null = null

async function load(model: string): Promise<string> {
  const progress = (event: { status?: string; progress?: number }) => {
    if (event.status === "progress" && typeof event.progress === "number") {
      postMessage({ type: "progress", progress: event.progress })
    }
  }
  const gpu = (
    navigator as { gpu?: { requestAdapter: () => Promise<unknown> } }
  ).gpu
  const adapter = gpu ? await gpu.requestAdapter().catch(() => null) : null
  const devices: ("webgpu" | "wasm")[] = adapter ? ["webgpu", "wasm"] : ["wasm"]
  let failure: unknown = null
  for (const device of devices) {
    try {
      generate = (await pipeline("text-generation", model, {
        dtype: device === "webgpu" ? "q4f16" : "q4",
        device,
        progress_callback: progress,
      })) as unknown as Generate
      return device
    } catch (error) {
      failure = error
    }
  }
  throw failure
}

self.onmessage = async (event: MessageEvent<Message>) => {
  const message = event.data
  if (message.type === "load") {
    try {
      const device = await load(message.model)
      postMessage({ type: "ready", device })
    } catch (error) {
      postMessage({ type: "failed", error: String(error) })
    }
    return
  }
  if (!generate) {
    postMessage({ type: "result", id: message.id, text: null })
    return
  }
  try {
    const output = await generate(
      [
        { role: "system", content: message.system },
        { role: "user", content: message.user },
      ],
      {
        max_new_tokens: message.maxTokens,
        do_sample: true,
        temperature: 0.8,
        top_p: 0.9,
        repetition_penalty: 1.15,
      },
    )
    const generated = output[0]?.generated_text
    const text =
      typeof generated === "string"
        ? generated
        : (generated?.[generated.length - 1]?.content ?? null)
    postMessage({ type: "result", id: message.id, text })
  } catch {
    postMessage({ type: "result", id: message.id, text: null })
  }
}
