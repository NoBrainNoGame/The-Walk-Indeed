"""Generates the vehicle sheet of The Walk, Indeed (seen from above).

- public/assets/vehicles/vehicles.png|json: `car`, `car-crushed`,
  `car-wreck`, `moto`, `moto-wreck`, `bike` and `horse` (2 walking frames),
  each facing right, left, down and up. Cars are 2 tiles long. Light grey
  bodies are tinted in the game. Grids of 24 px per tile, scaled x2. Frame
  names are prefixed with the sheet name ("vehicles-car-right").

Usage: python3 tools/sprites/vehicles.py
"""

from __future__ import annotations

import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "assets" / "vehicles"
NAME = "vehicles"
SCALE = 2

Color = tuple[int, int, int, int]


def rgb(hex_color: str, alpha: int = 255) -> Color:
    value = int(hex_color.lstrip("#"), 16)
    return (value >> 16 & 255, value >> 8 & 255, value & 255, alpha)


OUTLINE = rgb("#0b0716")
SHADOW = rgb("#0b0716", 110)
BODY = rgb("#e4dce6")
BODY_LIGHT = rgb("#ffffff")
BODY_DARK = rgb("#a89cae")
GLASS = rgb("#2a3048")
GLASS_LIGHT = rgb("#5a6a90")
TIRE = rgb("#1a1420")
LIGHT = rgb("#f2c45a")
TAIL = rgb("#c0182a")
CRUSH = rgb("#3a3038")
CRUSH_LIGHT = rgb("#6a5a68")
RUST = rgb("#6a3a2a")
RUST_DARK = rgb("#3a2018")
BURN = rgb("#1c1418")
SEAT = rgb("#30202a")
HORSE = rgb("#7a4a30")
HORSE_DARK = rgb("#4a2a1c")
HORSE_LIGHT = rgb("#9a6440")
MANE = rgb("#2a1810")
SADDLE = rgb("#c08040")


def canvas(width: int, height: int) -> Image.Image:
    return Image.new("RGBA", (width, height), (0, 0, 0, 0))


def box(image: Image.Image, x0: int, y0: int, x1: int, y1: int, color: Color) -> None:
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            image.putpixel((x, y), color)


def outline(image: Image.Image) -> Image.Image:
    result = image.copy()
    for y in range(image.height):
        for x in range(image.width):
            if image.getpixel((x, y))[3] != 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < image.width and 0 <= ny < image.height:
                    if image.getpixel((nx, ny))[3] == 255:
                        result.putpixel((x, y), OUTLINE)
                        break
    return result


def with_shadow(image: Image.Image) -> Image.Image:
    result = canvas(image.width, image.height)
    for y in range(image.height):
        for x in range(image.width):
            if image.getpixel((x, y))[3] == 255 and y + 2 < image.height:
                result.putpixel((x, y + 2), SHADOW)
    result.alpha_composite(image)
    return result


def car(state: str = "") -> Image.Image:
    image = canvas(48, 24)
    wreck = state == "wreck"
    body = RUST if wreck else BODY
    dark = RUST_DARK if wreck else BODY_DARK
    glass = BURN if wreck else GLASS
    for x0 in (8, 33):
        box(image, x0, 3, x0 + 6, 20, TIRE)
    box(image, 3, 5, 44, 18, body)
    box(image, 2, 6, 45, 17, body)
    box(image, 3, 5, 44, 5, BODY_LIGHT if not wreck else RUST)
    box(image, 3, 18, 44, 18, dark)
    box(image, 15, 7, 27, 16, dark)
    box(image, 28, 7, 31, 16, glass)
    box(image, 11, 7, 14, 16, glass)
    if not wreck:
        box(image, 29, 8, 29, 11, GLASS_LIGHT)
        box(image, 12, 8, 12, 10, GLASS_LIGHT)
        box(image, 45, 7, 45, 8, LIGHT)
        box(image, 45, 15, 45, 16, LIGHT)
        box(image, 2, 7, 2, 8, TAIL)
        box(image, 2, 15, 2, 16, TAIL)
    if state == "crushed":
        box(image, 37, 6, 45, 17, CRUSH)
        for x, y in ((38, 8), (40, 12), (42, 9), (39, 15), (43, 14)):
            box(image, x, y, x + 1, y, CRUSH_LIGHT)
        box(image, 30, 9, 30, 14, BODY_LIGHT)
        box(image, 29, 11, 31, 11, BODY_LIGHT)
    if wreck:
        for x, y in ((5, 8), (20, 10), (24, 14), (35, 7), (40, 13), (17, 6)):
            box(image, x, y, x + 2, y + 1, BURN)
    return with_shadow(outline(image))


def moto(wreck: bool = False) -> Image.Image:
    image = canvas(24, 24)
    body = RUST if wreck else BODY
    box(image, 1, 10, 6, 13, TIRE)
    box(image, 17, 10, 22, 13, TIRE)
    box(image, 6, 9, 17, 14, body)
    box(image, 7, 10, 12, 13, SEAT)
    box(image, 15, 6, 16, 17, OUTLINE if not wreck else RUST_DARK)
    if not wreck:
        box(image, 18, 11, 18, 12, LIGHT)
        box(image, 13, 9, 14, 9, BODY_LIGHT)
    else:
        box(image, 9, 11, 11, 12, BURN)
    return with_shadow(outline(image))


def bike() -> Image.Image:
    image = canvas(24, 24)
    for x0 in (1, 16):
        box(image, x0, 10, x0 + 6, 13, TIRE)
        box(image, x0 + 2, 11, x0 + 4, 12, (0, 0, 0, 0))
    box(image, 6, 11, 17, 12, BODY)
    box(image, 9, 10, 11, 13, SEAT)
    box(image, 16, 7, 16, 16, BODY_DARK)
    return with_shadow(outline(image))


def horse(frame: int) -> Image.Image:
    image = canvas(24, 24)
    legs = (2, -2) if frame == 0 else (-2, 2)
    for x, shift in ((7, legs[0]), (15, legs[1])):
        box(image, x + shift, 6, x + shift + 1, 8, HORSE_DARK)
        box(image, x - shift, 15, x - shift + 1, 17, HORSE_DARK)
    box(image, 1, 11, 5, 12, MANE)
    box(image, 5, 8, 17, 15, HORSE)
    box(image, 5, 8, 17, 8, HORSE_LIGHT)
    box(image, 5, 15, 17, 15, HORSE_DARK)
    box(image, 17, 10, 21, 13, HORSE)
    box(image, 21, 10, 22, 13, HORSE_DARK)
    box(image, 16, 10, 18, 13, MANE)
    box(image, 9, 9, 13, 14, SADDLE)
    return with_shadow(outline(image))


def directions(image: Image.Image) -> dict[str, Image.Image]:
    return {
        "right": image,
        "left": image.transpose(Image.FLIP_LEFT_RIGHT),
        "down": image.rotate(-90, expand=True),
        "up": image.rotate(90, expand=True),
    }


SPRITES = {
    "car": lambda: car(),
    "car-crushed": lambda: car("crushed"),
    "car-wreck": lambda: car("wreck"),
    "moto": lambda: moto(),
    "moto-wreck": lambda: moto(True),
    "bike": bike,
    "horse-0": lambda: horse(0),
    "horse-1": lambda: horse(1),
}


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    images: dict[str, Image.Image] = {}
    for name, draw in SPRITES.items():
        base = draw()
        for direction, image in directions(base).items():
            if name.startswith("horse-"):
                key = f"horse-{direction}-{name[-1]}"
            else:
                key = f"{name}-{direction}"
            images[key] = image.resize(
                (image.width * SCALE, image.height * SCALE), Image.NEAREST
            )

    width = sum(image.width for image in images.values())
    height = max(image.height for image in images.values())
    sheet = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    frames: dict[str, dict] = {}
    x = 0
    for name, image in images.items():
        sheet.alpha_composite(image, (x, 0))
        w, h = image.size
        frames[f"{NAME}-{name}"] = {
            "frame": {"x": x, "y": 0, "w": w, "h": h},
            "sourceSize": {"w": w, "h": h},
            "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h},
        }
        x += w

    sheet.save(OUT_DIR / f"{NAME}.png")
    (OUT_DIR / f"{NAME}.json").write_text(
        json.dumps(
            {
                "frames": frames,
                "meta": {
                    "image": f"{NAME}.png",
                    "format": "RGBA8888",
                    "size": {"w": sheet.width, "h": sheet.height},
                    "scale": "1",
                },
            },
            indent=2,
        )
        + "\n"
    )


if __name__ == "__main__":
    main()
