"""Generates the vehicle sheet of The Walk, Indeed (seen from above).

- public/assets/vehicles/vehicles.png|json: `car`, `car-crushed`,
  `car-wreck`, `moto`, `moto-wreck`, `bike` and `horse` (2 walking frames),
  each in ANGLES headings (0 = facing east, clockwise), so they turn
  smoothly in bends. Each vehicle is a small voxel model, a stack of
  horizontal slices: every slice is rotated, then drawn one pixel higher
  than the one below (sprite stacking), which gives the 3/4 view of the
  houses (top seen from above, sides standing). Light grey bodies are
  tinted in the game. Scaled x2. Frame names are prefixed with the sheet
  name ("vehicles-car-3", "vehicles-horse-3-1"); each frame's anchor is the
  middle of the body on the ground.

Usage: python3 tools/sprites/vehicles.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "assets" / "vehicles"
NAME = "vehicles"
SCALE = 2

Color = tuple[int, int, int, int]


def rgb(hex_color: str, alpha: int = 255) -> Color:
    value = int(hex_color.lstrip("#"), 16)
    return (value >> 16 & 255, value >> 8 & 255, value & 255, alpha)


OUTLINE = rgb("#0b0716")
SHADOW = rgb("#0b0716", 120)
BODY_LIGHT = rgb("#ffffff")
BODY = rgb("#e6dfe8")
BODY_MID = rgb("#bcb0c2")
BODY_DARK = rgb("#8a7e94")
BODY_DEEP = rgb("#5e5468")
GLASS = rgb("#243052")
GLASS_MID = rgb("#3c5280")
GLASS_LIGHT = rgb("#9ab4ff")
TIRE = rgb("#1a1420")
TIRE_LIGHT = rgb("#3a3040")
HUB = rgb("#9a94a4")
HUB_LIGHT = rgb("#d8d4e0")
CHROME = rgb("#6a6478")
LIGHT = rgb("#f2c45a")
LIGHT_HOT = rgb("#fff2c0")
TAIL = rgb("#c0182a")
TAIL_HOT = rgb("#ff5a5a")
PLATE = rgb("#d8d0a0")
CRUSH = rgb("#3a3038")
CRUSH_LIGHT = rgb("#6a5a68")
RUST = rgb("#7a4430")
RUST_LIGHT = rgb("#9a5a3a")
RUST_DARK = rgb("#3a2018")
BURN = rgb("#1c1418")
ENGINE = rgb("#4a4458")
SEAT = rgb("#30202a")
SEAT_LIGHT = rgb("#4a3440")
HORSE = rgb("#8a5634")
HORSE_DARK = rgb("#5a3420")
HORSE_DEEP = rgb("#3a2014")
HORSE_LIGHT = rgb("#b07448")
MANE = rgb("#2a1810")
MANE_LIGHT = rgb("#4a3020")
SADDLE = rgb("#c08040")
SADDLE_DARK = rgb("#7a4a24")
EYE = rgb("#0b0716")


def canvas(width: int, height: int) -> Image.Image:
    return Image.new("RGBA", (width, height), (0, 0, 0, 0))


class Pen:
    def __init__(self, image: Image.Image) -> None:
        self.image = image
        self.draw = ImageDraw.Draw(image)

    def box(self, x0: int, y0: int, x1: int, y1: int, color: Color) -> None:
        self.draw.rectangle((x0, y0, x1, y1), fill=color)

    def dot(self, x: int, y: int, color: Color) -> None:
        if 0 <= x < self.image.width and 0 <= y < self.image.height:
            self.image.putpixel((x, y), color)

    def poly(self, points: list[tuple[int, int]], color: Color) -> None:
        self.draw.polygon(points, fill=color)

    def line(self, points: list[tuple[int, int]], color: Color) -> None:
        self.draw.line(points, fill=color)

    def oval(self, x0: int, y0: int, x1: int, y1: int, color: Color) -> None:
        self.draw.ellipse((x0, y0, x1, y1), fill=color)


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


def grounded(image: Image.Image, shadow: tuple[int, int, int, int]) -> Image.Image:
    """Outlines `image` and lays it on an oval shadow (x0, y0, x1, y1)."""
    result = canvas(image.width, image.height)
    ImageDraw.Draw(result).ellipse(shadow, fill=SHADOW)
    result.alpha_composite(outline(image))
    return result



ANGLES = 16


class Model:
    """A voxel model: `height` slices of `length` x `width` pixels, the
    front towards +x."""

    def __init__(self, length: int, width: int, height: int) -> None:
        self.length = length
        self.width = width
        self.layers = [canvas(length, width) for _ in range(height)]

    def pen(self, z: int) -> Pen:
        return Pen(self.layers[z])

    def box(self, z0: int, z1: int, x0: int, y0: int, x1: int, y1: int, color: Color) -> None:
        for z in range(z0, z1 + 1):
            self.pen(z).box(x0, y0, x1, y1, color)

    def rounded(self, z: int, x0: int, y0: int, x1: int, y1: int, color: Color) -> None:
        pen = self.pen(z)
        pen.box(x0 + 1, y0, x1 - 1, y1, color)
        pen.box(x0, y0 + 1, x1, y1 - 1, color)

    def dot(self, z: int, x: int, y: int, color: Color) -> None:
        self.pen(z).dot(x, y, color)

    def wheel(self, cx: int, y0: int, y1: int, radius: int, ring: bool = False) -> None:
        """A wheel standing along x (seen from the side, a disc)."""
        for z in range(0, radius * 2 + 1):
            if z >= len(self.layers):
                break
            half = int(math.sqrt(max(0, radius * radius - (z - radius) ** 2)) + 0.5)
            pen = self.pen(z)
            if ring and 0 < z < radius * 2:
                pen.box(cx - half, y0, cx - half, y1, TIRE)
                pen.box(cx + half, y0, cx + half, y1, TIRE)
            else:
                pen.box(cx - half, y0, cx + half, y1, TIRE)
        if not ring:
            self.box(radius, radius, cx, y0, cx, y1, HUB)

    def footprint(self) -> Image.Image:
        image = canvas(self.length, self.width)
        for layer in self.layers:
            image.alpha_composite(layer)
        return image


def render(model: Model, angle: float) -> tuple[Image.Image, tuple[float, float]]:
    """The model turned by `angle` degrees (clockwise on screen), and the
    middle of its footprint in the image."""
    size = int(math.ceil(math.hypot(model.length, model.width))) + 4
    height = len(model.layers)

    def turned(image: Image.Image) -> Image.Image:
        square = canvas(size, size)
        square.alpha_composite(
            image, ((size - image.width) // 2, (size - image.height) // 2)
        )
        return square.rotate(-angle, resample=Image.NEAREST)

    stack = canvas(size, size + height)
    for z, layer in enumerate(model.layers):
        stack.alpha_composite(turned(layer), (0, height - z))
    footprint = turned(model.footprint())
    shadow = canvas(size, size + height + 2)
    mask = footprint.split()[3]
    shadow.paste(SHADOW, (1, height + 2), mask)
    shadow.alpha_composite(outline(stack), (0, 0))
    box = shadow.getbbox() or (0, 0, 1, 1)
    image = shadow.crop(box)
    center = (size / 2 - box[0], height + size / 2 - box[1])
    return image, center


def car(state: str) -> Model:
    wreck = state == "wreck"
    crushed = state == "crushed"
    model = Model(40, 18, 10)
    low = BODY_DEEP if not wreck else RUST_DARK
    dark = BODY_DARK if not wreck else RUST_DARK
    mid = BODY_MID if not wreck else RUST
    top = BODY if not wreck else RUST_LIGHT
    light = BODY_LIGHT if not wreck else RUST_LIGHT
    model.box(0, 0, 2, 3, 37, 14, low)
    for x in (5, 30):
        model.box(0, 0 if wreck else 2, x, 0, x + 5, 1, TIRE)
        model.box(0, 0 if wreck else 2, x, 16, x + 5, 17, TIRE)
        if not wreck:
            model.dot(1, x + 2, 0, HUB)
            model.dot(1, x + 2, 17, HUB)
    model.rounded(2, 0, 2, 39, 15, dark)
    for z in (3, 4):
        model.rounded(z, 0, 0, 39, 17, mid)
        model.box(z, z, 0, 2, 0, 15, CHROME if not wreck else RUST_DARK)
        model.box(z, z, 39, 2, 39, 15, CHROME if not wreck else RUST_DARK)
    if not wreck and not crushed:
        for y0 in (2, 14):
            model.box(4, 4, 39, y0, 39, y0 + 1, LIGHT)
            model.box(4, 4, 0, y0, 0, y0 + 1, TAIL)
    if not wreck:
        model.box(3, 3, 0, 8, 0, 9, PLATE)
    model.rounded(5, 0, 0, 39, 17, top)
    model.rounded(6, 0, 0, 39, 17, light)
    model.box(6, 6, 31, 2, 31, 15, top)
    model.box(6, 6, 6, 2, 6, 15, top)
    if crushed:
        for z in (5, 6):
            model.layers[z].paste((0, 0, 0, 0), (30, 0, 40, 18))
        model.rounded(4, 30, 0, 39, 17, CRUSH)
        for x, y in ((32, 4), (35, 10), (37, 6), (33, 13)):
            model.dot(4, x, y, CRUSH_LIGHT)
    glass = GLASS if not wreck else BURN
    glass_mid = GLASS_MID if not wreck else BURN
    for z, (x0, x1) in ((7, (11, 28)), (8, (12, 27))):
        model.rounded(z, x0, 1, x1, 16, glass if z == 7 else glass_mid)
        model.box(z, z, x0 + 2, 3, x1 - 2, 14, SEAT if not wreck else BURN)
        for x in (x0 + 7, x0 + 8):
            model.dot(z, x, 1, top)
            model.dot(z, x, 16, top)
    model.rounded(9, 13, 2, 26, 15, light if not wreck else BURN)
    if not wreck:
        model.box(9, 9, 14, 3, 25, 3, BODY_LIGHT)
        model.box(8, 8, 27, 3, 27, 14, GLASS_LIGHT)
    if crushed:
        for x, y in ((27, 5), (27, 11), (12, 8)):
            model.dot(8, x, y, GLASS_LIGHT)
        for x, y in ((16, 6), (21, 10)):
            model.dot(9, x, y, CRUSH_LIGHT)
    if wreck:
        model.layers[9] = canvas(40, 18)
        model.rounded(9, 15, 4, 24, 13, BURN)
    return model


def moto(wreck: bool) -> Model:
    model = Model(24, 8, 10)
    if wreck:
        model.box(0, 0, 2, 1, 21, 6, RUST_DARK)
        model.box(1, 1, 4, 2, 18, 5, RUST)
        model.box(2, 2, 7, 3, 15, 4, RUST_LIGHT)
        model.box(0, 1, 0, 2, 3, 5, TIRE)
        model.box(0, 1, 20, 2, 23, 5, TIRE)
        return model
    model.wheel(4, 3, 4, 3)
    model.wheel(19, 3, 4, 3)
    model.box(2, 4, 7, 2, 15, 5, ENGINE)
    model.box(3, 3, 8, 2, 14, 2, CHROME)
    model.box(5, 5, 10, 2, 16, 5, BODY_MID)
    model.box(6, 6, 11, 2, 16, 5, BODY_LIGHT)
    model.box(5, 6, 4, 2, 10, 5, SEAT)
    model.box(7, 7, 5, 2, 10, 5, SEAT_LIGHT)
    model.box(3, 7, 17, 3, 18, 4, CHROME)
    model.box(8, 8, 17, 0, 17, 7, CHROME)
    model.dot(8, 17, 0, TIRE)
    model.dot(8, 17, 7, TIRE)
    model.box(6, 6, 19, 3, 19, 4, LIGHT)
    model.box(5, 5, 3, 3, 3, 4, TAIL)
    return model


def bike() -> Model:
    model = Model(22, 6, 9)
    model.wheel(4, 2, 3, 3, ring=True)
    model.wheel(17, 2, 3, 3, ring=True)
    model.box(3, 3, 4, 2, 17, 3, BODY_MID)
    for z, x in ((4, 9), (5, 9), (6, 8)):
        model.box(z, z, x, 2, x, 3, BODY_MID)
    model.box(5, 5, 9, 2, 15, 3, BODY)
    model.box(4, 7, 15, 2, 15, 3, CHROME)
    model.box(7, 7, 7, 2, 9, 3, SEAT)
    model.box(8, 8, 15, 0, 15, 5, CHROME)
    return model


def horse(step: int) -> Model:
    model = Model(30, 10, 16)
    stride = 2 if step else -2
    for x, y in ((8 - stride, 2), (8 + stride, 7), (20 + stride, 2), (20 - stride, 7)):
        model.box(0, 0, x, y, x + 1, y, MANE)
        model.box(1, 6, x, y, x + 1, y, HORSE_DARK)
    for z in range(6, 11):
        color = HORSE_DEEP if z == 6 else HORSE_DARK if z < 9 else HORSE
        model.pen(z).oval(4, 1, 24, 8, color)
    model.pen(10).oval(5, 2, 23, 7, HORSE_LIGHT)
    model.box(10, 11, 11, 1, 16, 8, SADDLE_DARK)
    model.box(11, 11, 12, 2, 15, 7, SADDLE)
    for z in range(9, 15):
        x = 20 + (z - 9)
        model.box(z, z, x, 3, x + 3, 6, HORSE if z < 14 else HORSE_LIGHT)
        model.box(z, z, x, 4, x, 5, MANE)
    model.box(13, 14, 25, 3, 29, 6, HORSE)
    model.box(15, 15, 25, 3, 28, 6, HORSE_LIGHT)
    model.box(15, 15, 25, 4, 25, 5, MANE_LIGHT)
    model.dot(14, 28, 3, EYE)
    model.dot(14, 28, 6, EYE)
    model.box(14, 15, 29, 4, 29, 5, HORSE_DEEP)
    for z, x in ((9, 2), (8, 1), (7, 1), (6, 0)):
        model.box(z, z, x, 4, x + 2, 5, MANE)
    return model


MODELS = {
    "car": lambda: car("intact"),
    "car-crushed": lambda: car("crushed"),
    "car-wreck": lambda: car("wreck"),
    "moto": lambda: moto(False),
    "moto-wreck": lambda: moto(True),
    "bike": bike,
    "horse-0": lambda: horse(0),
    "horse-1": lambda: horse(1),
}


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    rows: list[list[tuple[str, Image.Image, tuple[float, float]]]] = []
    for name, build in MODELS.items():
        model = build()
        row = []
        for index in range(ANGLES):
            image, center = render(model, index * 360 / ANGLES)
            image = image.resize((image.width * SCALE, image.height * SCALE), Image.NEAREST)
            if name.startswith("horse-"):
                key = f"horse-{index}-{name[-1]}"
            else:
                key = f"{name}-{index}"
            row.append((key, image, (center[0] * SCALE, center[1] * SCALE)))
        rows.append(row)

    width = max(sum(image.width for _, image, _ in row) for row in rows)
    height = sum(max(image.height for _, image, _ in row) for row in rows)
    sheet = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    frames: dict[str, dict] = {}
    y = 0
    for row in rows:
        x = 0
        for key, image, center in row:
            sheet.alpha_composite(image, (x, y))
            w, h = image.size
            frames[f"{NAME}-{key}"] = {
                "frame": {"x": x, "y": y, "w": w, "h": h},
                "sourceSize": {"w": w, "h": h},
                "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h},
                "anchor": {"x": round(center[0] / w, 4), "y": round(center[1] / h, 4)},
            }
            x += w
        y += max(image.height for _, image, _ in row)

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
