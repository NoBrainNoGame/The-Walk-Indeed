import { Assets, Container, Sprite as PixiSprite, Texture } from "pixi.js"
import ContainerEntity from "../entities/ContainerEntity.ts"

export default class Sprite extends ContainerEntity {
  private _texture!: Texture
  public sprite!: PixiSprite

  public constructor(
    private _parentContainer: Container,
    private _textureName: `/${string}.png`,
    private _onInit?: (this: Sprite, sprite: PixiSprite) => unknown,
  ) {
    super()
  }

  public override async onSetup() {
    await super.onSetup()

    this._texture = await Assets.load(`/assets${this._textureName}`)

    this.sprite = PixiSprite.from(this._texture)

    this._container.addChild(this.sprite)

    this._onInit?.call(this, this.sprite)
  }

  public onUpdate(): void {}

  public onDestroy(): void {
    this.sprite.removeAllListeners()
    this.sprite.destroy(true)
  }

  public async onEnterViewport(): Promise<void> {
    this._parentContainer.addChild(this._container)
  }

  public onExitViewport(): void {
    this._parentContainer.removeChild(this._container)
  }
}
