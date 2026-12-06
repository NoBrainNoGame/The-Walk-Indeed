import type { KnowledgeName } from "../data/knowledges.ts"
import {
  LESSON_DURATION_MS,
  MAX_TAUGHT_KNOWLEDGES,
} from "../utils/constants.ts"

export enum LessonRefusal {
  AlreadyKnown = "alreadyKnown",
  NotNeeded = "notNeeded",
  TeacherDoesNotKnow = "teacherDoesNotKnow",
  TooManyTaught = "tooManyTaught",
}

export type Lesson = {
  readonly knowledge: KnowledgeName
  readonly teacher: Knowledges
  elapsedMs: number
}

/**
 * Knowledges of one character. Background knowledges are innate; others can
 * only be taught, if the student needs it, the teacher knows it and the
 * student has not been taught too many knowledges yet.
 */
export default class Knowledges {
  /**
   * Knowledges the character personally needs (set by orders and roles).
   */
  public readonly needs = new Set<KnowledgeName>()

  private readonly _known: Set<KnowledgeName>
  private readonly _taught = new Set<KnowledgeName>()
  private _lesson: Lesson | null = null

  public constructor(innate: Iterable<KnowledgeName>) {
    this._known = new Set(innate)
  }

  public get known(): ReadonlySet<KnowledgeName> {
    return this._known
  }

  public get taught(): ReadonlySet<KnowledgeName> {
    return this._taught
  }

  /**
   * Replaces what is known (loading a save).
   */
  public restore(known: KnowledgeName[], taught: KnowledgeName[]): void {
    this._known.clear()
    for (const knowledge of known) this._known.add(knowledge)
    this._taught.clear()
    for (const knowledge of taught) this._taught.add(knowledge)
  }

  public get lesson(): Readonly<Lesson> | null {
    return this._lesson
  }

  public has(knowledge: KnowledgeName): boolean {
    return this._known.has(knowledge)
  }

  public canLearn(
    knowledge: KnowledgeName,
    teacher: Knowledges,
  ): LessonRefusal | null {
    if (this.has(knowledge)) return LessonRefusal.AlreadyKnown
    if (!this.needs.has(knowledge)) return LessonRefusal.NotNeeded
    if (!teacher.has(knowledge)) return LessonRefusal.TeacherDoesNotKnow
    if (this._taught.size >= MAX_TAUGHT_KNOWLEDGES)
      return LessonRefusal.TooManyTaught
    return null
  }

  /**
   * Starts (or replaces) the current lesson. Returns why it was refused, if so.
   */
  public startLesson(
    knowledge: KnowledgeName,
    teacher: Knowledges,
  ): LessonRefusal | null {
    const refusal = this.canLearn(knowledge, teacher)
    if (refusal === null) this._lesson = { knowledge, teacher, elapsedMs: 0 }
    return refusal
  }

  public cancelLesson(): void {
    this._lesson = null
  }

  /**
   * Adds time spent following the teacher. Returns the knowledge once learned.
   */
  public followLesson(deltaMs: number): KnowledgeName | null {
    const lesson = this._lesson
    if (!lesson) return null

    lesson.elapsedMs += deltaMs

    if (lesson.elapsedMs < LESSON_DURATION_MS) return null

    this._lesson = null
    this._known.add(lesson.knowledge)
    this._taught.add(lesson.knowledge)
    this.needs.delete(lesson.knowledge)

    return lesson.knowledge
  }
}
