export const survivorSprites = ["nick", "charles", "larry"] as const

export type SurvivorSprite = (typeof survivorSprites)[number]

export const civilianZombieSprites = [
  "zombie-office",
  "zombie-worker",
  "zombie-jogger",
] as const

export type ZombieSprite =
  | `${SurvivorSprite}-zombie`
  | (typeof civilianZombieSprites)[number]

export type SpriteName = SurvivorSprite | ZombieSprite

export function spritesheetUrl(name: SpriteName): string {
  return `/assets/sprites/${name}.json`
}
