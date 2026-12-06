"""Generates the world tileset of The Walk, Indeed.

Ground tiles are drawn on a 24x24 grid and scaled x2 into 48x48 frames, like
the character sheets. Props (trees, rocks) are taller and anchored at their
base. Frames are prefixed with "tiles-" to avoid Assets cache collisions.

Usage: python3 tools/sprites/tiles.py
"""

from __future__ import annotations

import json
import random
from collections.abc import Callable
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
TILES_DIR = ROOT / "public" / "assets" / "tiles"
NAME = "tiles"

GRID = 24
SCALE = 2

Color = tuple[int, int, int, int]


def rgb(hex_color: str) -> Color:
    value = int(hex_color.lstrip("#"), 16)
    return (value >> 16 & 255, value >> 8 & 255, value & 255, 255)


GRASS = rgb("#3f6b3a")
GRASS_LIGHT = rgb("#4f7d45")
GRASS_DARK = rgb("#335a31")
FOREST = rgb("#2c4a2c")
FOREST_LIGHT = rgb("#365736")
FLOWER_RED = rgb("#b8434a")
FLOWER_YELLOW = rgb("#d8b84a")
DIRT = rgb("#6b5238")
DIRT_LIGHT = rgb("#7d6244")
DIRT_DARK = rgb("#57432e")
SAND = rgb("#b8a374")
SAND_DARK = rgb("#a08c60")
WATER = rgb("#2b4f72")
WATER_LIGHT = rgb("#4a7398")
WATER_DARK = rgb("#223f5c")
ROAD = rgb("#3a3940")
ROAD_LIGHT = rgb("#46454c")
ROAD_DARK = rgb("#302f35")
ROAD_LINE = rgb("#c9a94a")
FLOOR = rgb("#6e4e34")
FLOOR_LIGHT = rgb("#80603f")
FLOOR_DARK = rgb("#563b27")
WALL = rgb("#5c5560")
WALL_LIGHT = rgb("#787078")
WALL_DARK = rgb("#3e3842")
OUTLINE = rgb("#181014")
TRUNK = rgb("#5a3d28")
TRUNK_DARK = rgb("#3f2a1c")
LEAVES = rgb("#2f5a2c")
LEAVES_LIGHT = rgb("#3f7238")
LEAVES_DARK = rgb("#244522")
PINE = rgb("#24483a")
PINE_LIGHT = rgb("#2f5a48")
ROCK = rgb("#6d6a70")
ROCK_LIGHT = rgb("#8a868c")
ROCK_DARK = rgb("#4f4c52")
SHADOW = (0, 0, 0, 80)


def canvas(width: int = GRID, height: int = GRID, fill: Color | None = None) -> Image.Image:
    return Image.new("RGBA", (width, height), fill or (0, 0, 0, 0))


def speckle(image: Image.Image, colors: list[Color], count: int, seed: int) -> None:
    rng = random.Random(seed)
    for _ in range(count):
        image.putpixel(
            (rng.randrange(image.width), rng.randrange(image.height)),
            rng.choice(colors),
        )


def grass(seed: int, extra: str = "") -> Image.Image:
    image = canvas(fill=GRASS)
    speckle(image, [GRASS_LIGHT, GRASS_DARK], 70, seed)
    rng = random.Random(seed + 1)
    if extra == "tufts":
        for _ in range(5):
            x, y = rng.randrange(1, GRID - 2), rng.randrange(2, GRID - 1)
            for dx, dy in ((0, 0), (1, -1), (2, 0)):
                image.putpixel((x + dx, y + dy), GRASS_LIGHT)
    if extra == "flowers":
        for _ in range(4):
            x, y = rng.randrange(1, GRID - 1), rng.randrange(1, GRID - 1)
            image.putpixel((x, y), rng.choice([FLOWER_RED, FLOWER_YELLOW]))
            image.putpixel((x, y + 1), GRASS_DARK)
    return image


def forest(seed: int) -> Image.Image:
    image = canvas(fill=FOREST)
    speckle(image, [FOREST_LIGHT, GRASS_DARK, DIRT_DARK], 60, seed)
    return image


def dirt(seed: int) -> Image.Image:
    image = canvas(fill=DIRT)
    speckle(image, [DIRT_LIGHT, DIRT_DARK], 80, seed)
    return image


def sand(seed: int) -> Image.Image:
    image = canvas(fill=SAND)
    speckle(image, [SAND_DARK], 40, seed)
    return image


def water(frame: int) -> Image.Image:
    image = canvas(fill=WATER)
    speckle(image, [WATER_DARK], 30, 7)
    for row in (3, 11, 19):
        for x in range(GRID):
            if (x + frame * 3 + row) % 8 < 3:
                image.putpixel((x, row + (frame if x % 2 else 0)), WATER_LIGHT)
    return image


def road(line: str = "") -> Image.Image:
    image = canvas(fill=ROAD)
    speckle(image, [ROAD_LIGHT, ROAD_DARK], 60, 3)
    if line == "h":
        for x in range(2, 14):
            image.putpixel((x, 11), ROAD_LINE)
            image.putpixel((x, 12), ROAD_LINE)
    if line == "v":
        for y in range(2, 14):
            image.putpixel((11, y), ROAD_LINE)
            image.putpixel((12, y), ROAD_LINE)
    return image


def floor(seed: int) -> Image.Image:
    image = canvas(fill=FLOOR)
    for y in range(0, GRID, 6):
        for x in range(GRID):
            image.putpixel((x, y), FLOOR_DARK)
        offset = (y // 6) * 7 % GRID
        image.putpixel((offset, y + 1), FLOOR_DARK)
        for x in range(GRID):
            if (x + offset) % GRID == 0:
                for dy in range(1, 6):
                    image.putpixel((x, y + dy), FLOOR_DARK)
    speckle(image, [FLOOR_LIGHT], 25, seed)
    return image


def wall() -> Image.Image:
    image = canvas(fill=WALL)
    for y in range(GRID):
        for x in range(GRID):
            row = y // 4
            if y % 4 == 3 or (x + (row % 2) * 4) % 8 == 7:
                image.putpixel((x, y), WALL_DARK)
            elif y % 4 == 0:
                image.putpixel((x, y), WALL_LIGHT)
    return image


def outline(image: Image.Image) -> Image.Image:
    result = image.copy()
    pixels = image.load()
    for y in range(image.height):
        for x in range(image.width):
            if pixels[x, y][3] != 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < image.width and 0 <= ny < image.height and pixels[nx, ny][3] == 255:
                    result.putpixel((x, y), OUTLINE)
                    break
    return result


def blob(image: Image.Image, cx: float, cy: float, rx: float, ry: float, color: Color) -> None:
    for y in range(image.height):
        for x in range(image.width):
            if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
                image.putpixel((x, y), color)


def with_shadow(prop: Image.Image, width: int) -> Image.Image:
    result = canvas(prop.width, prop.height)
    base = prop.height - 2
    for x in range(prop.width // 2 - width, prop.width // 2 + width):
        for dy in (0, 1):
            result.putpixel((x, base + dy), SHADOW)
    result.alpha_composite(outline(prop))
    return result


def tree() -> Image.Image:
    image = canvas(GRID, 32)
    for y in range(20, 30):
        for x in range(10, 14):
            image.putpixel((x, y), TRUNK if x < 12 else TRUNK_DARK)
    blob(image, 12, 12, 10, 10, LEAVES_DARK)
    blob(image, 11, 10, 8, 8, LEAVES)
    blob(image, 9, 7, 4, 3, LEAVES_LIGHT)
    speckle_in(image, LEAVES_DARK, LEAVES, 12, 11)
    return with_shadow(image, 7)


def pine() -> Image.Image:
    image = canvas(GRID, 32)
    for y in range(24, 30):
        for x in range(11, 13):
            image.putpixel((x, y), TRUNK_DARK)
    for level, (top, half) in enumerate(((2, 4), (8, 7), (14, 9))):
        for y in range(top, top + 10):
            spread = round(half * (y - top + 1) / 10)
            for x in range(12 - spread, 12 + spread):
                light = x < 12 and level < 2
                image.putpixel((x, y), PINE_LIGHT if light else PINE)
    return with_shadow(image, 6)


def rock() -> Image.Image:
    image = canvas()
    blob(image, 12, 15, 9, 6, ROCK_DARK)
    blob(image, 11, 14, 8, 5, ROCK)
    blob(image, 9, 12, 4, 2, ROCK_LIGHT)
    return with_shadow(image, 8)


CABINET = rgb("#7a5534")
CABINET_LIGHT = rgb("#93683f")
CABINET_DARK = rgb("#5a3e26")
FRIDGE = rgb("#c8ccd0")
FRIDGE_LIGHT = rgb("#e4e6e8")
FRIDGE_DARK = rgb("#9a9ea4")
CRATE = rgb("#9a7444")
CRATE_DARK = rgb("#6e5230")
INSIDE = rgb("#20161a")
HANDLE = rgb("#d8b84a")


def box(image: Image.Image, x0: int, y0: int, x1: int, y1: int, color: Color) -> None:
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            image.putpixel((x, y), color)


def cabinet(opened: bool) -> Image.Image:
    image = canvas(GRID, 28)
    box(image, 3, 2, 20, 25, CABINET)
    box(image, 3, 2, 20, 4, CABINET_LIGHT)
    box(image, 3, 23, 20, 25, CABINET_DARK)
    if opened:
        box(image, 5, 7, 18, 21, INSIDE)
        box(image, 5, 13, 18, 13, CABINET_DARK)
        box(image, 1, 6, 4, 22, CABINET_LIGHT)
        box(image, 19, 6, 22, 22, CABINET_LIGHT)
    else:
        box(image, 11, 6, 12, 22, CABINET_DARK)
        image.putpixel((9, 14), HANDLE)
        image.putpixel((14, 14), HANDLE)
    return with_shadow(image, 9)


def fridge(opened: bool) -> Image.Image:
    image = canvas(GRID, 28)
    box(image, 5, 1, 18, 25, FRIDGE)
    box(image, 5, 1, 18, 2, FRIDGE_LIGHT)
    box(image, 5, 24, 18, 25, FRIDGE_DARK)
    box(image, 5, 9, 18, 9, FRIDGE_DARK)
    if opened:
        box(image, 7, 11, 16, 22, INSIDE)
        box(image, 7, 16, 16, 16, FRIDGE_DARK)
        box(image, 17, 10, 21, 24, FRIDGE_LIGHT)
    else:
        box(image, 15, 4, 15, 7, FRIDGE_DARK)
        box(image, 15, 12, 15, 17, FRIDGE_DARK)
    return with_shadow(image, 8)


def crate(opened: bool) -> Image.Image:
    image = canvas(GRID, 24)
    box(image, 3, 6, 20, 21, CRATE)
    for x in (3, 20):
        box(image, x, 6, x, 21, CRATE_DARK)
    for y in (6, 13, 21):
        box(image, 3, y, 20, y, CRATE_DARK)
    if opened:
        box(image, 5, 7, 18, 12, INSIDE)
        box(image, 2, 1, 21, 4, CRATE)
        box(image, 2, 4, 21, 4, CRATE_DARK)
    else:
        for i in range(14):
            image.putpixel((4 + i, 14 + i // 2), CRATE_DARK)
    return with_shadow(image, 9)


def speckle_in(image: Image.Image, target: Color, color: Color, count: int, seed: int) -> None:
    rng = random.Random(seed)
    spots = [
        (x, y)
        for y in range(image.height)
        for x in range(image.width)
        if image.getpixel((x, y)) == target
    ]
    for spot in rng.sample(spots, min(count, len(spots))):
        image.putpixel(spot, color)


TILES: dict[str, Callable[[], Image.Image]] = {
    "grass-0": lambda: grass(1),
    "grass-1": lambda: grass(2, "tufts"),
    "grass-2": lambda: grass(3, "flowers"),
    "forest-0": lambda: forest(4),
    "forest-1": lambda: forest(5),
    "dirt-0": lambda: dirt(6),
    "dirt-1": lambda: dirt(7),
    "sand-0": lambda: sand(8),
    "water-0": lambda: water(0),
    "water-1": lambda: water(1),
    "road-0": lambda: road(),
    "road-h": lambda: road("h"),
    "road-v": lambda: road("v"),
    "floor-0": lambda: floor(9),
    "floor-1": lambda: floor(10),
    "wall-0": wall,
    "tree": tree,
    "pine": pine,
    "rock": rock,
    "cabinet": lambda: cabinet(False),
    "cabinet-open": lambda: cabinet(True),
    "fridge": lambda: fridge(False),
    "fridge-open": lambda: fridge(True),
    "crate": lambda: crate(False),
    "crate-open": lambda: crate(True),
}


def main() -> None:
    TILES_DIR.mkdir(parents=True, exist_ok=True)

    images = {name: draw() for name, draw in TILES.items()}
    width = sum(image.width for image in images.values()) * SCALE
    height = max(image.height for image in images.values()) * SCALE
    sheet = Image.new("RGBA", (width, height), (0, 0, 0, 0))

    frames: dict[str, dict] = {}
    x = 0
    for name, image in images.items():
        scaled = image.resize((image.width * SCALE, image.height * SCALE), Image.NEAREST)
        sheet.alpha_composite(scaled, (x, 0))
        w, h = scaled.size
        frames[f"{NAME}-{name}"] = {
            "frame": {"x": x, "y": 0, "w": w, "h": h},
            "sourceSize": {"w": w, "h": h},
            "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h},
        }
        x += w

    sheet.save(TILES_DIR / f"{NAME}.png")
    (TILES_DIR / f"{NAME}.json").write_text(
        json.dumps(
            {
                "frames": frames,
                "animations": {"water": [f"{NAME}-water-0", f"{NAME}-water-1"]},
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
