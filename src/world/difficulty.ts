import {
  ZOMBIE_BASE_SPAWN_INTERVAL_MS,
  ZOMBIE_INITIAL_COUNT,
  ZOMBIE_MAX_ACTIVE,
  ZOMBIE_MIN_SPAWN_INTERVAL_MS,
  ZOMBIE_SPAWN_INTERVAL_DECAY_MS,
  ZOMBIES_PER_MINUTE,
} from "../utils/constants.ts"

export type ZombieWave = {
  maxActive: number
  spawnIntervalMs: number
}

/**
 * The longer the survivors last, the more zombies and the faster they come.
 */
export function zombieWave(elapsedMs: number): ZombieWave {
  const minutes = elapsedMs / 60_000

  return {
    maxActive: Math.min(
      ZOMBIE_MAX_ACTIVE,
      Math.round(ZOMBIE_INITIAL_COUNT + minutes * ZOMBIES_PER_MINUTE),
    ),
    spawnIntervalMs: Math.max(
      ZOMBIE_MIN_SPAWN_INTERVAL_MS,
      ZOMBIE_BASE_SPAWN_INTERVAL_MS - minutes * ZOMBIE_SPAWN_INTERVAL_DECAY_MS,
    ),
  }
}
