import { EventEmitter, type Ticker } from "pixi.js"

export default abstract class Entity extends EventEmitter {
  public parent: Entity | null = null
  public children: Entity[] = []
  public isSetup = false
  public isDestroyed = false

  public async onSetup(): Promise<void> {}

  public onUpdate(_ticker: Ticker): void {}

  public onDestroy(): void {}

  public addChild(...entities: Entity[]): void {
    for (const entity of entities) {
      entity.parent = this
      this.children.push(entity)

      if (this.isSetup && !entity.isSetup) {
        entity.setup().catch((error: Error) => {
          error.message = `Error setting up child entity: ${error.message}`
          throw error
        })
      }
    }
  }

  public removeChild(...entities: Entity[]): void {
    for (const entity of entities) {
      entity.parent = null
      this.children = this.children.filter((child) => child !== entity)
      entity.destroy()
    }
  }

  public async setup(): Promise<void> {
    this.isDestroyed = false
    await this.onSetup()
    await Promise.all(
      this.children.map((child) => (child.isSetup ? null : child.setup())),
    )
    this.isSetup = true
  }

  public update(ticker: Ticker): void {
    if (!this.isSetup) return
    this.onUpdate(ticker)
    for (const child of this.children) child.update(ticker)
  }

  public destroy(): void {
    if (this.isDestroyed) return
    this.isDestroyed = true
    this.isSetup = false
    for (const child of this.children) child.destroy()
    this.children = []
    this.onDestroy()
    this.removeAllListeners()
  }
}
