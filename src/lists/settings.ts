import { EventEmitter } from "pixi.js"

export type SettingName = keyof typeof settings

export type Setting<ValueType extends "boolean" | "number" | "string"> = {
  displayName: string
  description: string
  valueType: ValueType
  initialValue: ValueType extends "boolean"
    ? boolean
    : ValueType extends "number"
      ? number
      : string
}

function createSetting<
  const ValueType extends "boolean" | "number" | "string",
>(setting: {
  displayName: string
  description: string
  valueType: ValueType
  initialValue: Setting<ValueType>["initialValue"]
}): Setting<ValueType> {
  return setting
}

export const settingEmitter = new EventEmitter()

export const settings = {
  music: createSetting({
    displayName: "Music on/off",
    description: "Turn the music on or off",
    valueType: "boolean",
    initialValue: true,
  }),
  musicVolume: createSetting({
    displayName: "Music volume",
    description: "Adjust the volume of the music",
    valueType: "number",
    initialValue: 0.5,
  }),
} satisfies Record<string, Setting<any>>

export function getSetting<Name extends SettingName>(
  name: Name,
): (typeof settings)[Name]["initialValue"] {
  const value = localStorage.getItem("settings")

  if (value) {
    const settings = JSON.parse(value)
    if (settings[name] !== undefined) {
      return settings[name]
    }
  }

  return settings[name].initialValue
}

export function setSetting<Name extends SettingName>(
  name: Name,
  value: (typeof settings)[Name]["initialValue"],
): void {
  const settings = JSON.parse(localStorage.getItem("settings") || "{}")

  settings[name] = value

  localStorage.setItem("settings", JSON.stringify(settings))

  settingEmitter.emit(name, value)
}
