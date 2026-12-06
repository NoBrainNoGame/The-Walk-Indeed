export const TILE_SIZE = 48

export const SOUND_RADIUS_PER_VOLUME = TILE_SIZE * 5

export const WALK_ANIMATION_SPEED = 8 / 60
export const IDLE_FRAME = 1

export const SURVIVOR_SPEED = 2

export const ZOMBIE_COUNT = 100
export const ZOMBIE_SPEED_RANGE = [0.2, 0.8] as const
export const ZOMBIE_DETECTION_RADIUS = TILE_SIZE * 3
export const ZOMBIE_DECISION_INTERVAL_MS = 100
export const ZOMBIE_TARGET_REACHED_DISTANCE = TILE_SIZE / 2
export const ZOMBIE_SPAWN_MARGIN = TILE_SIZE

export const SPATIAL_GRID_CELL_SIZE = TILE_SIZE * 4

export const DEBUG_KEY = "F3"

export const MAX_TAUGHT_KNOWLEDGES = 3
export const LESSON_DURATION_MS = 10 * 60 * 1000
export const LESSON_FOLLOW_DISTANCE = TILE_SIZE * 3
