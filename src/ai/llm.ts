import { EventEmitter } from "pixi.js"
import { getSetting, settingEmitter } from "../data/settings.ts"
import {
  LLM_MAX_TOKENS,
  LLM_MODEL,
  LLM_TIMEOUT_MS,
} from "../utils/constants.ts"
import { type ChatPrompt, cleanLine } from "./lines.ts"

export type LlmStatus = "off" | "loading" | "ready" | "failed"

type Reply =
  | { type: "progress"; progress: number }
  | { type: "ready"; device: string }
  | { type: "failed"; error: string }
  | { type: "result"; id: number; text: string | null }

/**
 * A small language model running in the player's browser (a Web Worker
 * with WebGPU, or WebAssembly), downloaded once then cached by the
 * browser. Only used for lines that do not matter to the game: troop
 * chatter and strangers' small talk. Everything works without it.
 */
class LocalLlm extends EventEmitter {
  public status: LlmStatus = "off"
  public progress = 0
  public device = ""
  public error = ""
  private _worker: Worker | null = null
  private _nextId = 0
  private _pending = new Map<number, (text: string | null) => void>()

  public constructor() {
    super()
    settingEmitter.on("aiTalk", (on: boolean) => {
      if (on) this.load()
      else this.unload()
    })
  }

  public get isReady(): boolean {
    return this.status === "ready"
  }

  public get isBusy(): boolean {
    return this._pending.size > 0
  }

  /**
   * Starts downloading and loading the model, when the setting allows it.
   */
  public load(): void {
    if (this._worker || !getSetting("aiTalk")) return
    if (typeof Worker === "undefined") return
    this.status = "loading"
    this.progress = 0
    const worker = new Worker(new URL("./llm.worker.ts", import.meta.url), {
      type: "module",
    })
    this._worker = worker
    worker.onmessage = (event: MessageEvent<Reply>) => this._receive(event.data)
    worker.onerror = () => this._fail()
    worker.postMessage({ type: "load", model: LLM_MODEL })
    this.emit("status", this.status)
  }

  public unload(): void {
    this._worker?.terminate()
    this._worker = null
    for (const resolve of this._pending.values()) resolve(null)
    this._pending.clear()
    this.status = "off"
    this.emit("status", this.status)
  }

  /**
   * One clean line for `prompt`, or null when the model is not ready, is
   * already talking, takes too long or says nothing usable.
   */
  public async say(
    prompt: ChatPrompt,
    maxTokens = LLM_MAX_TOKENS,
  ): Promise<string | null> {
    const text = await this.ask(prompt, maxTokens)
    return text === null ? null : cleanLine(text)
  }

  /**
   * The model's raw answer to `prompt` (for answers the game parses).
   */
  public ask(
    prompt: ChatPrompt,
    maxTokens = LLM_MAX_TOKENS,
  ): Promise<string | null> {
    const worker = this._worker
    if (!worker || !this.isReady || this.isBusy) return Promise.resolve(null)
    const id = this._nextId++
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this._pending.delete(id)
        resolve(null)
      }, LLM_TIMEOUT_MS)
      this._pending.set(id, (text) => {
        clearTimeout(timeout)
        resolve(text)
      })
      worker.postMessage({ type: "generate", id, maxTokens, ...prompt })
    })
  }

  private _receive(reply: Reply): void {
    if (reply.type === "progress") {
      this.progress = reply.progress
      return
    }
    if (reply.type === "ready") {
      this.status = "ready"
      this.device = reply.device
      this.emit("status", this.status)
      return
    }
    if (reply.type === "failed") {
      this.error = reply.error
      this._fail()
      return
    }
    const resolve = this._pending.get(reply.id)
    this._pending.delete(reply.id)
    resolve?.(reply.text)
  }

  private _fail(): void {
    this._worker?.terminate()
    this._worker = null
    this.status = "failed"
    this.emit("status", this.status)
  }
}

export const llm = new LocalLlm()

Object.assign(globalThis, { __LLM__: llm })
