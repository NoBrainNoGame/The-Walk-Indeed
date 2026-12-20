export const orderKinds = {
  none: "No order",
  follow: "Follow the leader",
  hold: "Hold position",
  watchCone: "Watch a direction",
  watch360: "Watch all around",
  search: "Search the area",
  medic: "Medic",
  learn: "Take a lesson",
  build: "Build the camp plan",
} as const

export type OrderKind = keyof typeof orderKinds

export const behaviours = {
  follow: "Follow the leader",
  stay: "Stay here",
  wander: "Wander around",
  camp: "Return to camp",
  patrol: "Patrol the camp",
} as const

export type Behaviour = keyof typeof behaviours

export const attitudes = {
  protocol: "Survival protocol",
  aggressive: "Aggressive",
  defensive: "Defensive",
  stealthy: "Stealthy",
} as const

export type Attitude = keyof typeof attitudes

export const fleeThresholds = [0, 0.1, 0.25, 0.5] as const

export const watchDirections = [
  "east",
  "south-east",
  "south",
  "south-west",
  "west",
  "north-west",
  "north",
  "north-east",
] as const

/**
 * How a survivor behaves without order or when something unexpected
 * happens, set in the planner.
 */
export type AutoPreferences = {
  behaviour: Behaviour
  attitude: Attitude
  firearms: boolean
  /**
   * Health ratio under which the survivor flees from nearby zombies.
   */
  fleeBelow: number
  /**
   * Finished tasks go back to the end of the list (patrols, routines).
   */
  repeatTasks: boolean
  /**
   * What happens to the task list when the player takes control.
   */
  onControl: ControlPolicy
}

export const controlPolicies = {
  pause: "Pause tasks",
  cancel: "Cancel tasks",
} as const

export type ControlPolicy = keyof typeof controlPolicies

export const defaultPreferences: AutoPreferences = {
  behaviour: "follow",
  attitude: "protocol",
  firearms: true,
  fleeBelow: 0.25,
  repeatTasks: false,
  onControl: "pause",
}

/**
 * Current order of a survivor in auto mode. `anchor` is where it was given
 * (post to hold, area to search) and `direction` indexes `watchDirections`.
 */
export type Order = {
  kind: OrderKind
  anchor: { x: number; y: number }
  direction: number
}
