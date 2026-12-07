export enum Direction {
  UP = "up",
  DOWN = "down",
  LEFT = "left",
  RIGHT = "right",
}

export enum GamepadButton {
  A = 0,
  B = 1,
  X = 2,
  Y = 3,
  LB = 4,
  RB = 5,
  LT = 6,
  RT = 7,
  Select = 8,
  Start = 9,
  LeftStick = 10,
  RightStick = 11,
  DPadUp = 12,
  DPadDown = 13,
  DPadLeft = 14,
  DPadRight = 15,
}

export enum GamepadAxis {
  LeftX = 0,
  LeftY = 1,
  RightX = 2,
  RightY = 3,
}

export enum GameAction {
  MoveUp,
  MoveDown,
  MoveLeft,
  MoveRight,
  Action,
  Cancel,
  Select,
  Menu,
  SwitchWeapon,
  Interact,
  Eat,
  Care,
  PreviousSurvivor,
  NextSurvivor,
  AutoMode,
  Build,
  Map,
  Handbrake,
}
