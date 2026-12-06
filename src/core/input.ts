import { Point } from "pixi.js"
import { GameAction, GamepadAxis, GamepadButton } from "../utils/enums.ts"

const DEADZONE = 0.1

const keyboardMap = new Map<string, GameAction>([
  ["z", GameAction.MoveUp],
  ["s", GameAction.MoveDown],
  ["q", GameAction.MoveLeft],
  ["d", GameAction.MoveRight],
  ["e", GameAction.Action],
  ["escape", GameAction.Cancel],
  ["enter", GameAction.Select],
  ["tab", GameAction.Menu],
])

const gamepadMap = new Map<GamepadButton, GameAction>([
  [GamepadButton.A, GameAction.Action],
  [GamepadButton.B, GameAction.Cancel],
  [GamepadButton.X, GameAction.Select],
  [GamepadButton.Start, GameAction.Menu],
  [GamepadButton.DPadUp, GameAction.MoveUp],
  [GamepadButton.DPadDown, GameAction.MoveDown],
  [GamepadButton.DPadLeft, GameAction.MoveLeft],
  [GamepadButton.DPadRight, GameAction.MoveRight],
])

class InputManager {
  public readonly movement = new Point()

  private readonly _pressedKeys = new Set<string>()
  private _gamepadIndex: number | null = null
  private _gamepad: Gamepad | null = null

  public constructor() {
    window.addEventListener("keydown", (event) => {
      this._pressedKeys.add(event.key.toLowerCase())
    })
    window.addEventListener("keyup", (event) => {
      this._pressedKeys.delete(event.key.toLowerCase())
    })
    window.addEventListener("blur", () => this._pressedKeys.clear())
    window.addEventListener("gamepadconnected", (event) => {
      this._gamepadIndex = event.gamepad.index
    })
    window.addEventListener("gamepaddisconnected", (event) => {
      if (event.gamepad.index === this._gamepadIndex) this._gamepadIndex = null
    })
  }

  public update(): void {
    this._gamepad =
      this._gamepadIndex === null
        ? null
        : (navigator.getGamepads()[this._gamepadIndex] ?? null)

    let x =
      this._digitalAxis(GameAction.MoveLeft, GameAction.MoveRight) +
      this._stickAxis(GamepadAxis.LeftX)
    let y =
      this._digitalAxis(GameAction.MoveUp, GameAction.MoveDown) +
      this._stickAxis(GamepadAxis.LeftY)

    const length = Math.hypot(x, y)

    if (length > 1) {
      x /= length
      y /= length
    }

    this.movement.set(x, y)
  }

  public isActionPressed(action: GameAction): boolean {
    if (this._isDigitalPressed(action)) return true

    switch (action) {
      case GameAction.MoveRight:
        return this._stickAxis(GamepadAxis.LeftX) > 0
      case GameAction.MoveLeft:
        return this._stickAxis(GamepadAxis.LeftX) < 0
      case GameAction.MoveDown:
        return this._stickAxis(GamepadAxis.LeftY) > 0
      case GameAction.MoveUp:
        return this._stickAxis(GamepadAxis.LeftY) < 0
      default:
        return false
    }
  }

  private _isDigitalPressed(action: GameAction): boolean {
    for (const [key, mappedAction] of keyboardMap) {
      if (mappedAction === action && this._pressedKeys.has(key)) return true
    }

    if (this._gamepad) {
      for (const [button, mappedAction] of gamepadMap) {
        if (mappedAction === action && this._gamepad.buttons[button]?.pressed)
          return true
      }
    }

    return false
  }

  private _digitalAxis(negative: GameAction, positive: GameAction): number {
    return (
      Number(this._isDigitalPressed(positive)) -
      Number(this._isDigitalPressed(negative))
    )
  }

  private _stickAxis(axis: GamepadAxis): number {
    const value = this._gamepad?.axes[axis] ?? 0
    return Math.abs(value) > DEADZONE ? value : 0
  }
}

export const input = new InputManager()
