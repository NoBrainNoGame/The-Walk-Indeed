import { describe, expect, test } from "bun:test"
import type { KnowledgeName } from "../data/knowledges.ts"
import {
  LESSON_DURATION_MS,
  MAX_TAUGHT_KNOWLEDGES,
} from "../utils/constants.ts"
import Knowledges, { LessonRefusal } from "./Knowledges.ts"

const doctor = new Knowledges(["medicine", "firstAid", "mechanics"])
const engineer = new Knowledges(["engineering"])

function studentNeeding(...needs: KnowledgeName[]) {
  const student = new Knowledges([])
  for (const need of needs) student.needs.add(need)
  return student
}

describe("Knowledges", () => {
  test("innate knowledges are known but not taught", () => {
    expect(doctor.has("medicine")).toBe(true)
    expect(doctor.has("engineering")).toBe(false)
    expect(doctor.taught.size).toBe(0)
  })

  test("refuses a lesson the student does not need", () => {
    expect(new Knowledges([]).canLearn("medicine", doctor)).toBe(
      LessonRefusal.NotNeeded,
    )
  })

  test("refuses a known knowledge", () => {
    const student = new Knowledges(["medicine"])
    student.needs.add("medicine")
    expect(student.canLearn("medicine", doctor)).toBe(
      LessonRefusal.AlreadyKnown,
    )
  })

  test("refuses a teacher who does not know it", () => {
    expect(studentNeeding("medicine").canLearn("medicine", engineer)).toBe(
      LessonRefusal.TeacherDoesNotKnow,
    )
  })

  test("learns after following the teacher long enough", () => {
    const student = studentNeeding("medicine")

    expect(student.startLesson("medicine", doctor)).toBeNull()
    expect(student.followLesson(LESSON_DURATION_MS - 1)).toBeNull()
    expect(student.has("medicine")).toBe(false)
    expect(student.followLesson(1)).toBe("medicine")
    expect(student.has("medicine")).toBe(true)
    expect(student.needs.has("medicine")).toBe(false)
    expect(student.lesson).toBeNull()
  })

  test(`cannot be taught more than ${MAX_TAUGHT_KNOWLEDGES} knowledges`, () => {
    const teacher = new Knowledges([
      "medicine",
      "firstAid",
      "mechanics",
      "engineering",
    ])
    const student = studentNeeding(
      "medicine",
      "firstAid",
      "mechanics",
      "engineering",
    )

    for (const knowledge of ["medicine", "firstAid", "mechanics"] as const) {
      student.startLesson(knowledge, teacher)
      student.followLesson(LESSON_DURATION_MS)
    }

    expect(student.taught.size).toBe(MAX_TAUGHT_KNOWLEDGES)
    expect(student.startLesson("engineering", teacher)).toBe(
      LessonRefusal.TooManyTaught,
    )
  })
})
