export function randomInRange(min: number, max: number): number {
  return Math.random() * (max - min) + min
}

export function randomIntInRange(min: number, max: number): number {
  return Math.floor(randomInRange(min, max))
}

export function randomEntry<T>(array: readonly T[]): T {
  return array[randomIntInRange(0, array.length)] as T
}
