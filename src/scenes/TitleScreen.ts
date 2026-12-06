import { sound } from "@pixi/sound"
import { Assets, Sprite, Text, type Texture, type Ticker } from "pixi.js"
import { pixi } from "../core/pixi.ts"
import Scene from "../core/Scene.ts"
import { getSetting, setSetting, settingEmitter } from "../data/settings.ts"
import Button from "../ui/Button.ts"
import Toggle from "../ui/Toggle.ts"

const MUSIC = "main"

export default class TitleScreen extends Scene {
  private _background!: Sprite

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this.container.label = "title-screen"

    if (!sound.exists(MUSIC)) sound.add(MUSIC, "/assets/main.mp3")
    if (getSetting("music")) sound.play(MUSIC, { loop: true })
    settingEmitter.on("music", this._onMusicChange, this)

    const { width, height } = pixi.screen

    this._background = new Sprite({
      texture: await Assets.load<Texture>("/assets/titlescreen-background.png"),
      anchor: 0.5,
      position: { x: width / 2, y: height / 2 },
    })

    const title = new Text({
      text: "The Walk, Indeed",
      position: { x: width / 2, y: height / 4 },
      anchor: 0.5,
      style: { fontFamily: "Impact", fontSize: 64 },
    })

    this.container.addChild(this._background, title)

    this.addChild(
      new Button(
        this.container,
        {
          text: "Start new game",
          position: { x: width / 2, y: height * 0.75 },
          anchor: 0.5,
          style: {
            fill: 0xffffff,
            fontSize: 32,
            stroke: { color: 0x330000, width: 5 },
          },
        },
        () => this.switchScene("survival"),
      ),
      new Toggle(this.container, {
        value: getSetting("music"),
        onTexture: "/assets/music-on.png",
        offTexture: "/assets/music-off.png",
        position: { x: width / 2, y: height / 2 },
        scale: 0.1,
        onToggle: (value) => setSetting("music", value),
      }),
    )
  }

  public override onUpdate(ticker: Ticker): void {
    this._background.scale.set(2 + Math.sin(ticker.lastTime / 10000))
  }

  public override onDestroy(): void {
    settingEmitter.off("music", this._onMusicChange, this)
    sound.stop(MUSIC)
    super.onDestroy()
  }

  private _onMusicChange(enabled: boolean): void {
    if (enabled) sound.play(MUSIC, { loop: true })
    else sound.stop(MUSIC)
  }
}
