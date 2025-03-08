export function randomInRange(min: number, max: number) {
  return Math.random() * (max - min) + min
}

export function randomIntInRange(min: number, max: number) {
  return Math.floor(randomInRange(min, max))
}

export function randomEntry<T>(array: T[]) {
  return array[randomIntInRange(0, array.length)]
}
