export const TILE_SIZE = 48

export const SOUND_RADIUS_PER_VOLUME = TILE_SIZE * 5

export const WALK_ANIMATION_SPEED = 8 / 60
export const IDLE_FRAME = 1

export const ACTION_DURATION_MS = 400
export const HIT_FLASH_MS = 120

export const SURVIVOR_SPEED = 2
export const SURVIVOR_MAX_HEALTH = 100

export const MELEE_ARC_DEGREES = 120
export const SHOT_HIT_RADIUS = TILE_SIZE / 2
export const SHOT_TRACER_MS = 80

export const CAMERA_SMOOTHING = 8

export const ZOMBIE_MAX_HEALTH = 100
export const ZOMBIE_ATTACK_RANGE = TILE_SIZE * 0.75
export const ZOMBIE_ATTACK_COOLDOWN_MS = 1500
export const ZOMBIE_BITE_BASE_CHANCE = 0.5
export const ZOMBIE_BITE_DAMAGE = 25
export const ZOMBIE_DESPAWN_DISTANCE = TILE_SIZE * 40
export const ZOMBIE_SPEED_RANGE = [0.2, 0.8] as const
export const ZOMBIE_DETECTION_RADIUS = TILE_SIZE * 3
export const ZOMBIE_DECISION_INTERVAL_MS = 100
export const ZOMBIE_TARGET_REACHED_DISTANCE = TILE_SIZE / 2
export const ZOMBIE_SPAWN_MARGIN = TILE_SIZE

export const ZOMBIE_INITIAL_COUNT = 20
export const ZOMBIES_PER_MINUTE = 15
export const ZOMBIE_MAX_ACTIVE = 200
export const ZOMBIE_BASE_SPAWN_INTERVAL_MS = 3000
export const ZOMBIE_MIN_SPAWN_INTERVAL_MS = 400
export const ZOMBIE_SPAWN_INTERVAL_DECAY_MS = 400

export const BITE_ZONE_WEIGHTS = { head: 0.1, extremity: 0.45, body: 0.45 }
export const INFECTION_ACTIVE_MS = 3 * 60 * 1000
export const INFECTION_FAINT_MS = 60 * 1000
export const INFECTION_FACTOR_RANGE = [0.75, 1.5] as const
export const DEATH_RISE_DELAY_MS = 60 * 1000

export const SPATIAL_GRID_CELL_SIZE = TILE_SIZE * 4

export const DEBUG_KEY = "F3"

export const MAX_TAUGHT_KNOWLEDGES = 3
export const LESSON_DURATION_MS = 10 * 60 * 1000
export const LESSON_FOLLOW_DISTANCE = TILE_SIZE * 3

/**
 * Title screen: the scene is drawn at roughly this many virtual pixels high,
 * then scaled up by an integer factor.
 */
export const TITLE_PIXEL_HEIGHT = 200
export const TITLE_MENU_LINE = 11
export const TITLE_ZOMBIE_COUNT = 9
export const TITLE_BLINK_MS = 400
export const TITLE_WINDOW_FLICKER_MS = 500

export const CHUNK_TILES = 16
export const CHUNK_SIZE = CHUNK_TILES * TILE_SIZE
export const CHUNK_LOAD_MARGIN = 1
export const CHUNK_UNLOAD_MARGIN = 2
export const CHUNK_DATA_KEEP_RADIUS = 6
export const CHUNK_LOADS_PER_FRAME = 2
export const WATER_FRAME_MS = 600

/**
 * Buildings are indexed in square blocks of ROAD_SPACING tiles. Roads are 2 * ROAD_HALF_WIDTH + 1 tiles wide.
 */
export const ROAD_SPACING = 40
export const ROAD_HALF_WIDTH = 1
/**
 * Major places (ghost towns, rare dead cities, military outposts) sit on a
 * jittered grid of POI_CELL_TILES (about 3 km, one per cell with
 * POI_CHANCE); roads link neighbours up to ROAD_MAX_LENGTH tiles apart.
 * Minor places (farms, gas stations, motels...) sit on a grid of
 * MINOR_POI_CELL_TILES, kept with MINOR_POI_CHANCE when a road passes
 * within MINOR_POI_ROAD_REACH. Roads are rasterized on demand in squares
 * of ROAD_RASTER_TILES; dead ends turn in circles of CUL_DE_SAC_RADIUS.
 */
export const POI_CELL_TILES = 2600
export const POI_CHANCE = 0.85
export const ROAD_MAX_LENGTH = 6200
export const MINOR_POI_CELL_TILES = 420
export const MINOR_POI_CHANCE = 0.55
export const MINOR_POI_ROAD_REACH = 160
export const ROAD_RASTER_TILES = 32
export const CUL_DE_SAC_RADIUS = 3.5
export const CONTAINER_CHANCE = 0.45
/**
 * Chance for a big enough building to have an upper floor.
 */
export const UPPER_FLOOR_CHANCE = 0.55
export const UPPER_FLOOR_MIN_AREA = 90
/**
 * Upper floors live in a far away copy of the tile grid, this many tiles to
 * the east of the ground floor.
 */
export const LEVEL_OFFSET_TILES = 1 << 16
/**
 * One window every this many wall tiles (ground floor, upper floor).
 */
export const WINDOW_SPACING = 5
export const UPPER_WINDOW_SPACING = 3
/**
 * Someone this close (in tiles) to a window sees through it.
 */
export const WINDOW_PEEK_TILES = 1
/**
 * Hits a zombie needs to smash a window, speed factor while climbing
 * through a broken one, and the health share below which a survivor is
 * too hurt to climb.
 */
export const WINDOW_HITS = 4
export const WINDOW_CLIMB_SPEED = 0.3
export const WINDOW_CLIMB_MIN_HEALTH = 0.35
export const WATER_LEVEL = -0.42
export const SHORE_LEVEL = -0.35
export const FOREST_LEVEL = 0.2
export const DIRT_LEVEL = -0.4
export const TREE_CHANCE_IN_FOREST = 0.3
export const TREE_CHANCE = 0.015
export const ROCK_CHANCE = 0.006

/**
 * Characters collide with the terrain through a square box around their feet.
 */
export const CHARACTER_COLLISION_HALF_SIZE = 10
export const CHARACTER_COLLISION_OFFSET_Y = 10
export const SPAWN_ATTEMPTS = 8

export const INVENTORY_MAX_WEIGHT = 20
export const INTERACT_RANGE = TILE_SIZE * 1.25
export const SEARCH_DURATION_MS = 2500

/**
 * Satiety (0-100) lost per minute, scaled by metabolism (×0.75 to ×1.25).
 */
export const HUNGER_PER_MINUTE = 8
export const HUNGER_FACTOR_RANGE = [0.75, 1.25] as const
export const STARVATION_DAMAGE_PER_MINUTE = 10
export const HUNGRY_THRESHOLD = 30

export const AMPUTATION_WINDOW_MS = 60 * 1000
export const AMPUTATION_CHANCE = { none: 0.15, firstAid: 0.6, medicine: 0.85 }
/**
 * Share of the successful rolls that are clean; the others leave a slow
 * hemorrhage.
 */
export const AMPUTATION_CLEAN_SHARE = 0.75
export const HEMORRHAGE_MS = 3 * 60 * 1000
export const SLOW_HEMORRHAGE_MS = 8 * 60 * 1000
export const FIRST_AID_STABILIZE_CHANCE = 0.6
export const LOST_LEG_SPEED_FACTOR = 0.6

export const TOAST_DURATION_MS = 3500

/**
 * Line of sight: survivors see up to this many tiles, walls and trees block
 * the view. Seen tiles are remembered and drawn dimmed.
 */
export const VISION_RADIUS_TILES = 13
export const VISION_INTERVAL_MS = 100
export const REMEMBERED_FOG_ALPHA = 0.55
export const FOG_COLOR = 0x0b0716
/**
 * How long a character or a piece of furniture out of sight stays drawn at
 * its remembered place, fading out.
 */
export const CHARACTER_MEMORY_MS = 2000
export const FURNITURE_MEMORY_MS = 30_000

/**
 * Melee: chance to land a blow and damage multiplier both grow with the
 * weapon skill (0-100).
 */
export const MELEE_HIT_CHANCE_RANGE = [0.55, 0.95] as const
export const MELEE_DAMAGE_FACTOR_RANGE = [0.5, 1.5] as const
/**
 * Firearms: the spread left at skill 100 (share of `spreadDegrees`).
 */
export const MIN_SPREAD_SHARE = 0.1
export const CLICK_TARGET_RADIUS = TILE_SIZE * 0.6

export const PATH_MAX_NODES = 1500
export const PATH_REPATH_MS = 800
export const WAYPOINT_REACHED_DISTANCE = TILE_SIZE * 0.3
export const ZOMBIE_PATH_MAX_NODES = 300
export const ZOMBIE_REPATH_MS = 1500

/**
 * Troop AI (survivors in auto mode).
 */
export const BRAIN_DECISION_MS = 250
export const AWARENESS_RADIUS = TILE_SIZE * 5
export const WATCH_CONE_RADIUS = TILE_SIZE * 11
export const WATCH_CONE_HALF_ANGLE = 40
export const WATCH_ALL_AROUND_RADIUS = TILE_SIZE * 7
export const DEFENSIVE_RADIUS = TILE_SIZE * 3
export const SELF_DEFENSE_RADIUS = TILE_SIZE * 1.3
/**
 * Survival protocol: this many standing zombies within the radius make a
 * group to run from rather than fight.
 */
export const PROTOCOL_CROWD = 3
export const PROTOCOL_CROWD_RADIUS = TILE_SIZE * 4
/**
 * Survival protocol: followers only fight a hunting zombie this close to a
 * member (`DEFENSIVE_RADIUS` for a member who is down, bleeding or under
 * `PROTOCOL_WEAK_HEALTH`), if the member is within `PROTOCOL_RESCUE_RADIUS`.
 */
export const PROTOCOL_DANGER_RADIUS = TILE_SIZE * 1.5
export const PROTOCOL_WEAK_HEALTH = 0.35
export const PROTOCOL_RESCUE_RADIUS = TILE_SIZE * 8
export const FIREARM_MIN_DISTANCE = TILE_SIZE * 1.6
export const FOLLOW_DISTANCE = TILE_SIZE * 2.5
export const ANCHOR_LEASH = TILE_SIZE * 3
export const WANDER_RADIUS_TILES = 4
export const FLEE_DISTANCE = TILE_SIZE * 5
export const SEARCH_AREA_RADIUS = TILE_SIZE * 10
export const SURVIVOR_PATH_MAX_NODES = 1500
export const PANIC_CHECK_MS = 1000
export const PANIC_RADIUS = TILE_SIZE * 4
export const PANIC_DURATION_MS = 4000
export const LEADER_INFLUENCE_RADIUS = TILE_SIZE * 8
export const AUTO_HEAL_BELOW = 0.5
export const AMPUTATION_WAIT_FOR_MEDIC_MS = 20_000
export const TARGET_CHAIN_RADIUS = TILE_SIZE * 7
export const TARGET_LOSE_RADIUS = TILE_SIZE * 12

/**
 * Planned actions queued in the planner, per survivor.
 */
export const PLAN_MAX_ACTIONS = 8
export const PLAN_MOVE_ARRIVE = TILE_SIZE / 2

export const CRAWL_HEALTH_RATIO = 0.2
export const CRAWL_SPEED_FACTOR = 0.4
export const AGONY_BEFORE_RISE_MS = 20_000
export const ZOMBIE_CRAWLER_CHANCE = 0.08
export const ZOMBIE_NO_ARM_CHANCE = 0.1
export const ZOMBIE_NO_LEG_CHANCE = 0.05
export const ZOMBIE_NO_LEG_SPEED_FACTOR = 0.7
export const GORE_MELEE_CHANCE = 0.5
export const CORPSE_LIFETIME_MS = 120_000
export const CORPSE_FADE_MS = 5000
export const CORPSE_MAX = 80
export const BLOOD_PARTICLES_PER_HIT = 7
export const BLOOD_PARTICLE_MS = 450
export const FLOATING_TEXT_MS = 900
export const PROMPT_HOVER_GRACE_MS = 400

/**
 * Radius of the circle around a character's feet that other standing
 * characters cannot enter (they are pushed apart).
 */
export const CHARACTER_FEET_RADIUS = 10
export const SEPARATION_STRENGTH = 0.5
export const SEPARATION_MAX_PUSH = 3

/**
 * Loud actions (volume >= NOISE_WAVE_MIN_VOLUME) send a visible wave and
 * draw every zombie within the wave's radius to its source.
 */
export const NOISE_WAVE_MIN_VOLUME = 1
export const NOISE_WAVE_MS = 1400
export const NOISE_REPEAT_MS = 1200

/**
 * How far a zombie sees another one walking somewhere with purpose (and then
 * follows it, which forms hordes).
 */
export const HORDE_RADIUS = TILE_SIZE * 4

/**
 * Camp (phase 5).
 */
export const BUILD_KNOWLEDGE_SPEED = 1.5
export const REPAIR_COST = 1
export const REPAIR_MS = 3000
export const ZOMBIE_STRUCTURE_DAMAGE = 10
export const WATCHTOWER_VISION_BONUS_TILES = 7
export const WATCHTOWER_REACH = TILE_SIZE * 1.6
export const CAMP_RADIUS_TILES = 5
export const CRAFT_SCRAP_COST = 1
export const CRAFT_NAILS = 6
export const CRAFT_MS = 3000
export const AUTOSAVE_MS = 20_000

/**
 * Strangers and diplomacy.
 */
export const STRANGER_CHUNK_CHANCE = 0.12
export const STRANGER_MIN_START_DISTANCE = TILE_SIZE * 20
export const PARODY_CHANCE = 0.35
export const STRANGER_WANDER_TILES = 3
export const STRANGER_DEFEND_RADIUS = TILE_SIZE * 4
export const STRANGER_HUNT_RADIUS = TILE_SIZE * 14
export const TALK_RANGE = TILE_SIZE * 2.5
export const HUMAN_HIT_DAMAGE_FACTOR = 0.6
export const LIE_DETECTION_BASE = 0.25
export const MAX_TROOP_SIZE = 8
export const SHAKEN_MS = 120_000
export const SHAKEN_MENTAL_HEALTH = 30
export const RAID_FIRST_MS = 6 * 60_000
export const RAID_INTERVAL_MS = 5 * 60_000
export const RAID_SIZE_MIN = 2
export const RAID_SIZE_MAX = 3
export const RAIDER_STRUCTURE_DAMAGE = 15

/**
 * Bullets go through bodies: up to BULLET_MAX_PIERCE targets, each one
 * taking BULLET_PIERCE_DAMAGE_FACTOR of what the previous one took.
 */
export const BULLET_MAX_PIERCE = 4
export const BULLET_PIERCE_DAMAGE_FACTOR = 0.65
export const HEADSHOT_BASE_CHANCE = 0.2
export const HEADSHOT_SKILL_CHANCE = 0.4

/**
 * Vehicles: chance per chunk of a parked vehicle on its roads, of a bicycle
 * near its houses and of a horse in its fields.
 */
export const ROAD_VEHICLE_CHANCE = 0.3
/**
 * Share of parking stalls with a car (or a motorbike) left in it.
 */
export const PARKING_CAR_CHANCE = 0.3
export const BIKE_CHANCE = 0.12
export const HORSE_CHANCE = 0.05
/**
 * Below this speed (px per frame), bumping into a wall does no harm.
 */
export const CRASH_MIN_SPEED = 2.5
/**
 * Damage to the front at full speed (the body takes half).
 */
export const CRASH_DAMAGE = 70
/**
 * Above this speed, the people inside get hurt by a crash.
 */
export const CRASH_INJURY_SPEED = 5
export const CRASH_INJURY = 30
/**
 * Above this speed, zombies in the way are run over.
 */
export const RUN_OVER_MIN_SPEED = 2
export const RUN_OVER_DAMAGE_PER_SPEED = 14
export const VEHICLE_FRICTION = 0.06
export const VEHICLE_BRAKE = 0.25
export const VEHICLE_REPAIR_MS = 8000
/**
 * Repairing a vehicle without its repair knowledge takes this many times
 * longer.
 */
export const UNSKILLED_REPAIR_FACTOR = 3
/**
 * Grip left with the handbrake pulled (drift), share of the top speed
 * reachable in reverse, speed kept when bouncing off a wall, sideways
 * slide (px per frame) that leaves skid marks.
 */
export const VEHICLE_HANDBRAKE_GRIP = 0.02
export const VEHICLE_REVERSE_SHARE = 0.4
export const VEHICLE_BOUNCE = 0.35
export const VEHICLE_SKID_SLIDE = 1.4
/**
 * Frames of velocity the camera looks ahead while driving.
 */
export const CAMERA_LOOKAHEAD_FRAMES = 22
/**
 * Liters poured by one jerrycan.
 */
export const JERRYCAN_LITERS = 10
export const BOARD_RANGE = TILE_SIZE * 4

/**
 * 2.5D: how much the ground plane leans back (0 for a flat top-down view).
 * Rows at the bottom of the screen are magnified up to 1 + this.
 */
export const PERSPECTIVE_TILT = 0.35

/**
 * Vertical edges of walls and houses lean away from the middle of the
 * screen by this share of their height per px of distance, as seen by a
 * camera looking down: their flanks facing the middle show.
 */
export const PERSPECTIVE_LEAN = 0.0012
/**
 * Height of a house storey seen in 2.5D, in px.
 */
export const STOREY_HEIGHT = TILE_SIZE

/**
 * Height of the walls inside houses (their brick face), in px.
 */
export const WALL_HEIGHT = TILE_SIZE / 2

/**
 * Share of a built camp structure's cost given back when taken down.
 */
export const SALVAGE_REFUND = 0.5

/**
 * Quests opened by failed actions: how long an unstarred one stays, how
 * many unstarred are kept, how many are shown, and the refresh rate.
 */
export const QUEST_TTL_MS = 90_000
export const QUEST_MAX_UNSTARRED = 3
export const QUEST_MAX_SHOWN = 4
export const QUEST_REFRESH_MS = 250
/**
 * After a delegation prompt is closed, the same request does not open it
 * again for this long (held keys, repeated tries).
 */
export const DELEGATION_COOLDOWN_MS = 4000

/**
 * Troop members closer than this to each other (in a chain) pool their
 * bags: costs, food, ammo and supplies come from the group.
 */
export const SHARED_BAG_RADIUS = TILE_SIZE * 4

/**
 * Headings drawn in the vehicle sheet (tools/sprites/vehicles.py ANGLES).
 */
export const VEHICLE_ANGLES = 16

/**
 * Local language model for minor lines (src/ai): the model downloaded from
 * the Hugging Face hub, the longest answer, and how long a line may take.
 */
export const LLM_MODEL = "HuggingFaceTB/SmolLM2-360M-Instruct"
export const LLM_MAX_TOKENS = 40
export const LLM_TIMEOUT_MS = 45_000
/**
 * Troop chatter: a member says something every CHATTER_MIN_MS to
 * CHATTER_MAX_MS while no walker hunts within CHATTER_QUIET_RADIUS.
 */
export const CHATTER_MIN_MS = 35_000
export const CHATTER_MAX_MS = 80_000
export const CHATTER_QUIET_RADIUS = TILE_SIZE * 9

/**
 * Jev (the decision AI) is asked through this server route, and given
 * this long to answer.
 */
export const JEV_ENDPOINT = "/api/jev"
export const JEV_TIMEOUT_MS = 6000

/**
 * A vegetable patch gives GARDEN_YIELD vegetables every GARDEN_GROW_MS (x
 * GARDEN_FARMING_SPEED faster when a member knows farming), up to
 * GARDEN_MAX_CROPS waiting to be picked.
 */
export const GARDEN_GROW_MS = 150_000
export const GARDEN_YIELD = 2
export const GARDEN_MAX_CROPS = 6
export const GARDEN_FARMING_SPEED = 2

/**
 * A stash counts in the bags of troop members this close to it.
 */
export const STASH_REACH = TILE_SIZE * CAMP_RADIUS_TILES * 3

/**
 * Order "Build the camp plan": sites farther than this are ignored; what
 * is missing is said at most every PLAN_WARN_MS.
 */
export const PLAN_SITE_REACH = TILE_SIZE * 40
export const PLAN_WARN_MS = 45_000

/**
 * A map piece shows the roads and buildings of one page of a road atlas:
 * a square of MAP_PAGE_TILES (about 1.5 km), the page where it was found
 * or one next to it.
 */
export const MAP_PAGE_TILES = 1300
