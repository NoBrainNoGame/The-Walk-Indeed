import { Point } from "pixi.js"
import { GameAction, GamepadAxis, GamepadButton } from "../utils/enums"

export class InputManager {
  private static instance: InputManager
  private gamepad: Gamepad | null = null
  private keyStates: Map<string, boolean> = new Map()
  private deadzone = 0.1

  // Mapping des touches du clavier
  private readonly keyboardMap: Map<string, GameAction> = new Map([
    ["z", GameAction.MoveUp],
    ["s", GameAction.MoveDown],
    ["q", GameAction.MoveLeft],
    ["d", GameAction.MoveRight],
    ["e", GameAction.Action],
    ["escape", GameAction.Cancel],
    ["enter", GameAction.Select],
    ["tab", GameAction.Menu],
  ])

  // Mapping des boutons de la manette
  private readonly gamepadMap: Map<GamepadButton, GameAction> = new Map([
    [GamepadButton.A, GameAction.Action],
    [GamepadButton.B, GameAction.Cancel],
    [GamepadButton.X, GameAction.Select],
    [GamepadButton.Start, GameAction.Menu],
    [GamepadButton.DPadUp, GameAction.MoveUp],
    [GamepadButton.DPadDown, GameAction.MoveDown],
    [GamepadButton.DPadLeft, GameAction.MoveLeft],
    [GamepadButton.DPadRight, GameAction.MoveRight],
  ])

  private constructor() {
    this.setupEventListeners()
  }

  public static getInstance(): InputManager {
    if (!InputManager.instance) {
      InputManager.instance = new InputManager()
    }
    return InputManager.instance
  }

  private setupEventListeners(): void {
    window.addEventListener("keydown", (e) =>
      this.keyStates.set(e.key.toLowerCase(), true),
    )
    window.addEventListener("keyup", (e) =>
      this.keyStates.set(e.key.toLowerCase(), false),
    )
    window.addEventListener("gamepadconnected", (e) => {
      console.log("Manette connectée:", e.gamepad)
      this.gamepad = e.gamepad
    })
    window.addEventListener("gamepaddisconnected", () => {
      console.log("Manette déconnectée")
      this.gamepad = null
    })
  }

  public update(): void {
    // Mise à jour de l'état de la manette
    if (this.gamepad) {
      this.gamepad = navigator.getGamepads()?.[this.gamepad.index] || null
    }
  }

  public isActionPressed(action: GameAction): boolean {
    // Vérification du clavier
    for (const [key, mappedAction] of this.keyboardMap) {
      if (mappedAction === action && this.keyStates.get(key)) {
        return true
      }
    }

    // Vérification de la manette
    if (this.gamepad) {
      // Vérification des boutons
      for (const [button, mappedAction] of this.gamepadMap) {
        if (mappedAction === action && this.gamepad.buttons[button].pressed) {
          return true
        }
      }

      // Vérification du stick analogique gauche pour les mouvements
      const leftX = this.gamepad.axes[GamepadAxis.LeftX]
      const leftY = this.gamepad.axes[GamepadAxis.LeftY]

      if (Math.abs(leftX) > this.deadzone || Math.abs(leftY) > this.deadzone) {
        switch (action) {
          case GameAction.MoveRight:
            return leftX > this.deadzone
          case GameAction.MoveLeft:
            return leftX < -this.deadzone
          case GameAction.MoveDown:
            return leftY > this.deadzone
          case GameAction.MoveUp:
            return leftY < -this.deadzone
        }
      }
    }

    return false
  }

  public getMovementVector(): Point {
    let x = 0
    let y = 0

    // Clavier
    if (this.keyStates.get("q")) x -= 1
    if (this.keyStates.get("d")) x += 1
    if (this.keyStates.get("z")) y -= 1
    if (this.keyStates.get("s")) y += 1

    // Manette
    if (this.gamepad) {
      const leftX = this.gamepad.axes[GamepadAxis.LeftX]
      const leftY = this.gamepad.axes[GamepadAxis.LeftY]

      if (Math.abs(leftX) > this.deadzone) x += leftX
      if (Math.abs(leftY) > this.deadzone) y += leftY

      // D-Pad
      if (this.gamepad.buttons[GamepadButton.DPadLeft].pressed) x -= 1
      if (this.gamepad.buttons[GamepadButton.DPadRight].pressed) x += 1
      if (this.gamepad.buttons[GamepadButton.DPadUp].pressed) y -= 1
      if (this.gamepad.buttons[GamepadButton.DPadDown].pressed) y += 1
    }

    // Normalisation pour les mouvements diagonaux
    if (x !== 0 && y !== 0) {
      const length = Math.sqrt(x * x + y * y)
      x /= length
      y /= length
    }

    return new Point(x, y)
  }
}
