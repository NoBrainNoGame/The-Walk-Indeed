import { mulberry32 } from "../utils/random.ts"
import { type BackgroundName, backgrounds } from "./backgrounds.ts"
import type { Characteristics } from "./characteristics.ts"
import type { CharacterPreset } from "./characters.ts"
import type { ItemStacks } from "./items.ts"
import type { SurvivorSprite } from "./sprites.ts"

/**
 * How a stranger first reacts: friendly ones talk easily, wary ones need
 * convincing, hostile ones (raiders) shoot first.
 */
export type Temperament = "friendly" | "wary" | "hostile"

export type StrangerPreset = CharacterPreset & {
  id: string
  temperament: Temperament
}

/**
 * Unique, hand-made strangers (each one can only be met once per world).
 */
export const parodyStrangers: StrangerPreset[] = [
  {
    id: "glen",
    displayName: "Glen Ree",
    description: "A former pizza courier who knows every shortcut in town",
    sprite: "glen",
    background: "civilian",
    temperament: "friendly",
    items: { bat: 1, soda: 2, pistolAmmo: 6 },
    characteristics: {
      mentalHealth: 70,
      charisma: 65,
      leadership: 30,
      metabolism: 70,
      closeCombatSkill: 45,
      strength: 40,
      dexterity: 85,
      firearmHandling: 35,
      socialEngineering: 30,
      diplomacy: 60,
    },
  },
  {
    id: "michelle",
    displayName: "Michelle",
    description: "A silent swordswoman walking with her own ghosts",
    sprite: "michelle",
    background: "civilian",
    temperament: "wary",
    items: { machete: 1, cannedFood: 1 },
    characteristics: {
      mentalHealth: 50,
      charisma: 40,
      leadership: 55,
      metabolism: 80,
      closeCombatSkill: 95,
      strength: 70,
      dexterity: 90,
      firearmHandling: 30,
      socialEngineering: 70,
      diplomacy: 20,
    },
  },
  {
    id: "herschel",
    displayName: "Herschel Greenly",
    description: "An old farm vet who still believes the sick can be cured",
    sprite: "herschel",
    background: "doctor",
    temperament: "wary",
    items: { medkit: 1, bandage: 3 },
    characteristics: {
      mentalHealth: 75,
      charisma: 55,
      leadership: 70,
      metabolism: 40,
      closeCombatSkill: 15,
      strength: 30,
      dexterity: 40,
      firearmHandling: 40,
      socialEngineering: 60,
      diplomacy: 75,
    },
  },
  {
    id: "megan",
    displayName: "Megan",
    description: "Smiles a lot, carries a bat wrapped in barbed wire",
    sprite: "megan",
    background: "civilian",
    temperament: "hostile",
    items: { bat: 1, pistol: 1, pistolAmmo: 12, cannedFood: 2 },
    characteristics: {
      mentalHealth: 90,
      charisma: 85,
      leadership: 90,
      metabolism: 70,
      closeCombatSkill: 80,
      strength: 75,
      dexterity: 55,
      firearmHandling: 60,
      socialEngineering: 80,
      diplomacy: 30,
    },
  },
]

const FIRST_NAMES = [
  "Sam",
  "Alex",
  "Jo",
  "Morgan",
  "Casey",
  "Lou",
  "Max",
  "Robin",
  "Dana",
  "Kim",
  "Pat",
  "Jesse",
  "Charlie",
  "Toni",
  "Ray",
  "Billie",
]
const LAST_NAMES = [
  "Walker",
  "Mercer",
  "Hale",
  "Crane",
  "Dunn",
  "Booker",
  "Price",
  "Vance",
  "Shaw",
  "Keller",
  "Lowe",
  "Fisher",
  "Moss",
  "Reyes",
  "Quinn",
  "Hart",
]
const WANDERER_SPRITES: SurvivorSprite[] = ["drifter", "wanderer"]
const RAIDER_SPRITES: SurvivorSprite[] = ["raider", "thug"]
const GEAR: ItemStacks[] = [
  { knife: 1, chips: 1 },
  { bat: 1, cannedFood: 1 },
  { knife: 1, bandage: 2 },
  { axe: 1, planks: 2 },
  { pistol: 1, pistolAmmo: 8 },
  { machete: 1, soda: 1, nails: 10 },
  { knife: 1, scrap: 2, cannedFood: 1 },
]

/**
 * A procedural stranger: name, job, stats and gear all come from `seed`, so
 * a given world always holds the same people.
 */
export function generateStranger(
  seed: number,
  temperament: Temperament,
): StrangerPreset {
  const random = mulberry32(seed)
  const pick = <T>(list: readonly T[]): T =>
    list[Math.floor(random() * list.length)] as T
  const stat = () => Math.round(15 + random() * 70)
  const hostile = temperament === "hostile"
  const background = pick(Object.keys(backgrounds) as BackgroundName[])
  const characteristics: Characteristics = {
    mentalHealth: stat(),
    charisma: stat(),
    leadership: stat(),
    metabolism: stat(),
    closeCombatSkill: stat(),
    strength: stat(),
    dexterity: stat(),
    firearmHandling: stat(),
    socialEngineering: stat(),
    diplomacy: stat(),
  }
  const gear = { ...pick(GEAR) }
  if (hostile && !gear.pistol && random() < 0.4) {
    gear.pistol = 1
    gear.pistolAmmo = 6
  }
  return {
    id: `stranger-${seed >>> 0}`,
    displayName: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
    description: hostile
      ? "Takes what others have built"
      : "Survived alone so far",
    sprite: pick(hostile ? RAIDER_SPRITES : WANDERER_SPRITES),
    background,
    temperament,
    items: gear,
    characteristics,
  }
}
