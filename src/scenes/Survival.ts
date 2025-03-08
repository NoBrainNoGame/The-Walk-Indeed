import { Container, Point } from "pixi.js"
import Scene from "../utils/Scene.ts"
import NPC from "../entities/NPC.ts"
import Player from "../entities/Player.ts"
import Zombie from "../entities/Zombie.ts"
import Character from "../entities/Character.ts"
import { randomEntry } from "../utils/random.ts"

export default class Survival extends Scene {
  public players: Player[] = []
  public zombies: Zombie[] = []

  /**
   * For floors, flowers, lakes, etc.
   */
  public floorStage!: Container

  /**
   * For sound indicators, etc.
   */
  public floorEffectsStage!: Container

  /**
   * For players, zombies, walls, houses, etc.
   */
  public characterStage!: Container

  /**
   * For birds, smoke, etc.
   */
  public skyStage!: Container

  public override async onSetup() {
    await super.onSetup()

    this._container.label = "survival"

    this.floorStage = new Container({ label: "floor" })
    this.floorEffectsStage = new Container({ label: "floor effects" })
    this.characterStage = new Container({ label: "characters" })
    this.skyStage = new Container({ label: "sky" })

    this.characterStage.sortableChildren = true

    this._container.addChild(
      this.floorStage,
      this.floorEffectsStage,
      this.characterStage,
      this.skyStage,
    )

    // const player = new Player(app, "/zombie.json", {
    //   isPlayable: true,
    // })
    //
    // const zombie = new Zombie(app, "/zombie.json", {})

    this.addPlayer(new NPC("/human.json", {}))

    for (let i = 0; i < 100; i++) {
      this.addZombie()
    }
  }

  public onUpdate() {
    // Calculate the average position of every player characters
    const averagePlayerPosition = this.players.reduce((acc, player) => {
      acc.x += player.position.x
      acc.y += player.position.y

      return acc
    }, new Point())

    averagePlayerPosition.x /= this.players.length
    averagePlayerPosition.y /= this.players.length

    // Update the world position

    this._container.position.set(
      this._app.screen.width / 2 - averagePlayerPosition.x,
      this._app.screen.height / 2 - averagePlayerPosition.y,
    )
  }

  public addPlayer(
    character: Character,
    options?: {
      select?: boolean
    },
  ) {
    const player = new Player(character.spritePath, {
      ...character.options,
      initialPosition: new Point(
        this._app.screen.width / 2,
        this._app.screen.height / 2,
      ),
    })

    this.players.push(player)

    if (options?.select) {
      this.selectPlayer(player)
    }

    this.addChild(player)
  }

  public addZombie() {
    const zombie = new Zombie("/zombie.json", {
      initialPosition: randomEntry([
        // random top
        { x: Math.random() * this._app.screen.width, y: -48 },
        // random right
        {
          x: this._app.screen.width + 48,
          y: Math.random() * this._app.screen.height,
        },
        // random bottom
        {
          x: Math.random() * this._app.screen.width,
          y: this._app.screen.height + 48,
        },
        // random left
        { x: -48, y: Math.random() * this._app.screen.height },
      ]),
    })

    this.zombies.push(zombie)

    this.addChild(zombie)
  }

  public selectPlayer(...players: Player[]) {
    this.players.forEach((player) => {
      player.selected = players.includes(player)
    })
  }
}
