import type { KnowledgeName } from "../data/knowledges.ts"
import {
  AMPUTATION_CHANCE,
  AMPUTATION_CLEAN_SHARE,
  FIRST_AID_STABILIZE_CHANCE,
  HUNGER_FACTOR_RANGE,
  HUNGER_PER_MINUTE,
} from "../utils/constants.ts"

export type MedicalTraining = "none" | "firstAid" | "medicine"

export type AmputationOutcome = "clean" | "slowHemorrhage" | "hemorrhage"

export function medicalTraining(
  has: (knowledge: KnowledgeName) => boolean,
): MedicalTraining {
  if (has("medicine")) return "medicine"
  if (has("firstAid")) return "firstAid"
  return "none"
}

export function amputationChance(training: MedicalTraining): number {
  return AMPUTATION_CHANCE[training]
}

/**
 * Outcome of an amputation from a roll in [0, 1): the lower the roll, the
 * cleaner the cut. Below the success chance the limb is lost; the worst
 * successes still bleed slowly; failures bleed out.
 */
export function amputationOutcome(
  training: MedicalTraining,
  roll: number,
): AmputationOutcome {
  const chance = amputationChance(training)
  if (roll < chance * AMPUTATION_CLEAN_SHARE) return "clean"
  if (roll < chance) return "slowHemorrhage"
  return "hemorrhage"
}

/**
 * Chance to stop a hemorrhage (one attempt per wound).
 */
export function stabilizeChance(training: MedicalTraining): number {
  if (training === "medicine") return 1
  if (training === "firstAid") return FIRST_AID_STABILIZE_CHANCE
  return 0
}

/**
 * Health restored by a medical item: halved without training when the item
 * needs it.
 */
export function healingAmount(
  healing: number,
  needsTraining: boolean,
  training: MedicalTraining,
): number {
  return needsTraining && training === "none" ? healing / 2 : healing
}

/**
 * Satiety lost per ms: a high metabolism burns food faster.
 */
export function hungerRate(metabolism: number): number {
  const [min, max] = HUNGER_FACTOR_RANGE
  const factor = min + (max - min) * Math.min(1, Math.max(0, metabolism / 100))
  return (HUNGER_PER_MINUTE * factor) / 60_000
}
