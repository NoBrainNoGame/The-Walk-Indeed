import { Point } from "pixi.js"
import { GameAction, GamepadAxis, GamepadButton } from "../utils/enums.ts"

const DEADZONE = 0.1

const keyboardMap = new Map<string, GameAction>([
  ["z", GameAction.MoveUp],
  ["s", GameAction.MoveDown],
  ["q", GameAction.MoveLeft],
  ["d", GameAction.MoveRight],
  ["e", GameAction.Action],
  ["r", GameAction.SwitchWeapon],
  ["f", GameAction.Interact],
  ["a", GameAction.Eat],
  ["c", GameAction.Care],
  ["escape", GameAction.Cancel],
  ["enter", GameAction.Select],
  ["tab", GameAction.Menu],
  ["w", GameAction.PreviousSurvivor],
  ["x", GameAction.NextSurvivor],
  ["v", GameAction.AutoMode],
  ["b", GameAction.Build],
  ["m", GameAction.Map],
  [" ", GameAction.Handbrake],
])

const gamepadMap = new Map<GamepadButton, GameAction>([
  [GamepadButton.A, GameAction.Action],
  [GamepadButton.B, GameAction.Cancel],
  [GamepadButton.X, GameAction.Interact],
  [GamepadButton.LB, GameAction.Eat],
  [GamepadButton.RB, GameAction.Care],
  [GamepadButton.Y, GameAction.SwitchWeapon],
  [GamepadButton.Start, GameAction.Menu],
  [GamepadButton.LT, GameAction.PreviousSurvivor],
  [GamepadButton.RT, GameAction.NextSurvivor],
  [GamepadButton.Select, GameAction.AutoMode],
  [GamepadButton.RightStick, GameAction.Build],
  [GamepadButton.DPadUp, GameAction.MoveUp],
  [GamepadButton.DPadDown, GameAction.MoveDown],
  [GamepadButton.DPadLeft, GameAction.MoveLeft],
  [GamepadButton.DPadRight, GameAction.MoveRight],
])

const allActions = Object.values(GameAction).filter(
  (value): value is GameAction => typeof value === "number",
)

class InputManager {
  public readonly movement = new Point()

  private readonly _pressedKeys = new Set<string>()
  private readonly _tappedKeys = new Set<string>()
  private readonly _pressed = new Set<GameAction>()
  private readonly _justPressed = new Set<GameAction>()
  private _gamepadIndex: number | null = null
  private _gamepad: Gamepad | null = null

  public constructor() {
    window.addEventListener("keydown", (event) => {
      const key = event.key.toLowerCase()
      if (keyboardMap.has(key)) event.preventDefault()
      this._pressedKeys.add(key)
      this._tappedKeys.add(key)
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

  /**
   * Polls keyboard and gamepad; call once per frame before reading input.
   * Keys tapped between two frames count as pressed for one frame.
   */
  public update(): void {
    this._gamepad =
      this._gamepadIndex === null
        ? null
        : (navigator.getGamepads()[this._gamepadIndex] ?? null)

    this._justPressed.clear()

    for (const action of allActions) {
      if (this._computePressed(action)) {
        if (!this._pressed.has(action)) this._justPressed.add(action)
        this._pressed.add(action)
      } else {
        this._pressed.delete(action)
      }
    }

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
    this._tappedKeys.clear()
  }

  public isActionPressed(action: GameAction): boolean {
    return this._pressed.has(action)
  }

  public isActionJustPressed(action: GameAction): boolean {
    return this._justPressed.has(action)
  }

  private _computePressed(action: GameAction): boolean {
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
      if (
        mappedAction === action &&
        (this._pressedKeys.has(key) || this._tappedKeys.has(key))
      )
        return true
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
