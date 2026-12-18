import { EventEmitter } from "pixi.js"

export type SettingName = keyof typeof settings

type SettingValueType = "boolean" | "number" | "string"

export type Setting<ValueType extends SettingValueType> = {
  displayName: string
  description: string
  valueType: ValueType
  initialValue: ValueType extends "boolean"
    ? boolean
    : ValueType extends "number"
      ? number
      : string
}

function createSetting<const ValueType extends SettingValueType>(
  setting: Setting<ValueType>,
): Setting<ValueType> {
  return setting
}

type SettingValues = {
  [Name in SettingName]: (typeof settings)[Name]["initialValue"]
}

const STORAGE_KEY = "settings"

export const settingEmitter = new EventEmitter()

function readStoredSettings(): Partial<SettingValues> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")
  } catch {
    return {}
  }
}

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
  sound: createSetting({
    displayName: "Sound on/off",
    description: "Sound effects, ambience and voices",
    valueType: "boolean",
    initialValue: true,
  }),
  soundVolume: createSetting({
    displayName: "Sound volume",
    description: "Adjust the volume of sound effects, ambience and voices",
    valueType: "number",
    initialValue: 0.8,
  }),
  aiTalk: createSetting({
    displayName: "AI talk",
    description:
      "Minor lines (troop chatter, small talk) written by a small model running in the browser",
    valueType: "boolean",
    initialValue: true,
  }),
} satisfies Record<string, Setting<SettingValueType>>

export function getSetting<Name extends SettingName>(
  name: Name,
): SettingValues[Name] {
  const stored: SettingValues[Name] | undefined = readStoredSettings()[name]
  return stored ?? (settings[name].initialValue as SettingValues[Name])
}

export function setSetting<Name extends SettingName>(
  name: Name,
  value: SettingValues[Name],
): void {
  const stored = readStoredSettings()

  stored[name] = value

  localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))

  settingEmitter.emit(name, value)
}
