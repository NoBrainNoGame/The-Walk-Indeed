import { Assets, BitmapText, type TextOptions } from "pixi.js"

export const PIXEL_FONT = "pixel"

/**
 * Size at which the pixel font is drawn 1:1. Use integer multiples.
 */
export const PIXEL_FONT_SIZE = 10

export async function loadPixelFont(): Promise<void> {
  await Assets.load(`/assets/fonts/${PIXEL_FONT}.fnt`)
}

export function pixelText(
  options: TextOptions & { scale?: number } = {},
): BitmapText {
  const { scale = 1, style, ...rest } = options
  return new BitmapText({
    ...rest,
    style: {
      ...(typeof style === "object" ? style : {}),
      fontFamily: PIXEL_FONT,
      fontSize: PIXEL_FONT_SIZE * scale,
    },
  })
}
