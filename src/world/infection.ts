import {
  BITE_ZONE_WEIGHTS,
  INFECTION_ACTIVE_MS,
  INFECTION_FACTOR_RANGE,
  INFECTION_FAINT_MS,
  ZOMBIE_BITE_BASE_CHANCE,
} from "../utils/constants.ts"

export type BiteZone = keyof typeof BITE_ZONE_WEIGHTS

/**
 * Timeline of an infected survivor, in scene time (ms).
 */
export type Infection = {
  zone: BiteZone
  infectedAt: number
  faintAt: number
  riseAt: number
}

/**
 * Chance for a zombie attack to land a bite, reduced by close combat skill.
 */
export function biteChance(closeCombatSkill: number): number {
  return ZOMBIE_BITE_BASE_CHANCE * (1 - 0.7 * clamp01(closeCombatSkill / 100))
}

/**
 * Picks the bitten zone from a roll in [0, 1).
 */
export function rollBiteZone(roll: number): BiteZone {
  let threshold = 0

  for (const [zone, weight] of Object.entries(BITE_ZONE_WEIGHTS)) {
    threshold += weight
    if (roll < threshold) return zone as BiteZone
  }

  return "body"
}

/**
 * Infection durations multiplier: a low metabolism lets the infection win
 * faster, a high one resists longer.
 */
export function infectionFactor(metabolism: number): number {
  const [min, max] = INFECTION_FACTOR_RANGE
  return min + (max - min) * clamp01(metabolism / 100)
}

export function createInfection(
  now: number,
  zone: BiteZone,
  metabolism: number,
): Infection {
  const factor = infectionFactor(metabolism)
  const faintAt = now + INFECTION_ACTIVE_MS * factor

  return {
    zone,
    infectedAt: now,
    faintAt,
    riseAt: faintAt + INFECTION_FAINT_MS * factor,
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}
