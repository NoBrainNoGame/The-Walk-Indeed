"""Generates the world tileset of The Walk, Indeed.

Ground tiles are drawn on a 24x24 grid and scaled x2 into 48x48 frames, like
the character sheets. Props (trees, rocks) are taller and anchored at their
base. Frames are prefixed with "tiles-" to avoid Assets cache collisions.

Usage: python3 tools/sprites/tiles.py
"""

from __future__ import annotations

import json
import math
import random
from collections.abc import Callable
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
TILES_DIR = ROOT / "public" / "assets" / "tiles"
NAME = "tiles"

GRID = 24
SCALE = 2

Color = tuple[int, int, int, int]


def rgb(hex_color: str) -> Color:
    value = int(hex_color.lstrip("#"), 16)
    return (value >> 16 & 255, value >> 8 & 255, value & 255, 255)


# Night palette, taken from the title screen: moonlit greens, plum walls with
# lit windows, purple asphalt.
GRASS = rgb("#2f4a3a")
GRASS_LIGHT = rgb("#3b5a46")
GRASS_DARK = rgb("#243a2f")
FOREST = rgb("#1f3329")
FOREST_LIGHT = rgb("#284034")
FLOWER_RED = rgb("#c0182a")
FLOWER_YELLOW = rgb("#f2c45a")
DIRT = rgb("#4a3a36")
DIRT_LIGHT = rgb("#5a4842")
DIRT_DARK = rgb("#3a2c2c")
SAND = rgb("#7a6a5c")
SAND_DARK = rgb("#665848")
WATER = rgb("#1c2a4a")
WATER_LIGHT = rgb("#3a5a8a")
WATER_DARK = rgb("#151f3a")
MOON = rgb("#f0dcb0")
ROAD = rgb("#241c2a")
ROAD_LIGHT = rgb("#2e2534")
ROAD_DARK = rgb("#1a1420")
ROAD_LINE = rgb("#8a6a3a")
FLOOR = rgb("#4e3530")
FLOOR_LIGHT = rgb("#5e423a")
FLOOR_DARK = rgb("#3a2624")
WALL = rgb("#3b2a48")
WALL_LIGHT = rgb("#4e3a5e")
WALL_DARK = rgb("#24182e")
WINDOW_LIT = rgb("#f2c45a")
WINDOW_GLOW = rgb("#b8884a")
WINDOW_DIM = rgb("#3a2a30")
OUTLINE = rgb("#0b0716")
TRUNK = rgb("#4a3028")
TRUNK_DARK = rgb("#30201c")
LEAVES = rgb("#244232")
LEAVES_LIGHT = rgb("#30543c")
LEAVES_DARK = rgb("#18301f")
PINE = rgb("#1c3a34")
PINE_LIGHT = rgb("#264a40")
ROCK = rgb("#4e4858")
ROCK_LIGHT = rgb("#6a6276")
ROCK_DARK = rgb("#363040")
SHADOW = (0, 0, 0, 80)


def canvas(width: int = GRID, height: int = GRID, fill: Color | None = None) -> Image.Image:
    return Image.new("RGBA", (width, height), fill or (0, 0, 0, 0))


BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def dither(image: Image.Image, color: Color, density: float, seed: int, waves: int = 1) -> None:
    """Ordered (Bayer) dithering of `color` over a smooth, tileable pattern,
    like the dithered skies of the title screen."""
    rng = random.Random(seed)
    phase_x, phase_y = rng.uniform(0, math.tau), rng.uniform(0, math.tau)
    for y in range(image.height):
        for x in range(image.width):
            value = 0.5 + 0.25 * math.sin(math.tau * waves * x / image.width + phase_x) + 0.25 * math.sin(math.tau * waves * y / image.height + phase_y)
            if BAYER[y % 4][x % 4] / 16 < value * density:
                image.putpixel((x, y), color)


def speckle(image: Image.Image, colors: list[Color], count: int, seed: int) -> None:
    rng = random.Random(seed)
    for _ in range(count):
        image.putpixel(
            (rng.randrange(image.width), rng.randrange(image.height)),
            rng.choice(colors),
        )


def grass(seed: int, extra: str = "") -> Image.Image:
    image = canvas(fill=GRASS)
    dither(image, GRASS_DARK, 0.45, seed)
    speckle(image, [GRASS_LIGHT], 22, seed)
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
    dither(image, FOREST_LIGHT, 0.35, seed)
    speckle(image, [GRASS_DARK, DIRT_DARK], 30, seed)
    return image


def dirt(seed: int) -> Image.Image:
    image = canvas(fill=DIRT)
    dither(image, DIRT_DARK, 0.5, seed)
    speckle(image, [DIRT_LIGHT], 30, seed)
    return image


def sand(seed: int) -> Image.Image:
    image = canvas(fill=SAND)
    dither(image, SAND_DARK, 0.4, seed)
    return image


def water(frame: int) -> Image.Image:
    image = canvas(fill=WATER)
    dither(image, WATER_DARK, 0.5, 7)
    for row in (3, 11, 19):
        for x in range(GRID):
            if (x + frame * 3 + row) % 8 < 3:
                image.putpixel((x, row + (frame if x % 2 else 0)), WATER_LIGHT)
    for x, y in ((5 + frame, 7), (17 - frame, 15)):
        image.putpixel((x, y), MOON)
    return image


def road(line: str = "") -> Image.Image:
    image = canvas(fill=ROAD)
    dither(image, ROAD_DARK, 0.4, 3)
    speckle(image, [ROAD_LIGHT], 25, 3)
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


def wall(window: str = "") -> Image.Image:
    image = canvas(fill=WALL)
    for y in range(GRID):
        for x in range(GRID):
            row = y // 4
            if y % 4 == 3 or (x + (row % 2) * 4) % 8 == 7:
                image.putpixel((x, y), WALL_DARK)
            elif y % 4 == 0:
                image.putpixel((x, y), WALL_LIGHT)
    if window:
        lit = window == "lit"
        box(image, 6, 5, 17, 18, WALL_DARK)
        box(image, 7, 6, 16, 17, WINDOW_LIT if lit else WINDOW_DIM)
        if lit:
            box(image, 7, 6, 16, 7, MOON)
            box(image, 7, 15, 16, 17, WINDOW_GLOW)
        box(image, 11, 6, 12, 17, WALL_DARK)
        box(image, 7, 11, 16, 12, WALL_DARK)
    return image


WALL_CAP = rgb("#5a466c")
WALL_CAP_LIGHT = rgb("#6c5880")
HALF = GRID // 2
QUARTERS = {"tl": (0, 0), "tr": (HALF, 0), "bl": (0, HALF), "br": (HALF, HALF)}


def bricks(
    image: Image.Image,
    top: int,
    colors: tuple[Color, Color, Color] | None = None,
) -> None:
    base, light, dark = colors or (WALL, WALL_LIGHT, WALL_DARK)
    for y in range(top, GRID):
        for x in range(GRID):
            row = (y - top) // 4
            if (y - top) % 4 == 3 or (x + (row % 2) * 4) % 8 == 7:
                image.putpixel((x, y), dark)
            elif (y - top) % 4 == 0:
                image.putpixel((x, y), light)
            else:
                image.putpixel((x, y), base)


def wall_cap(kind: str) -> Image.Image:
    """Top of a wall seen from above, RPG Maker autotile style: `kind` says
    which sides end (outer: all, hedge: top and bottom, vedge: left and
    right, inner: only the corners, full: none). Cut into quarters."""
    image = canvas(fill=WALL_CAP)
    dither(image, WALL_CAP_LIGHT, 0.18, 21)
    top = bottom = kind in ("outer", "hedge")
    left = right = kind in ("outer", "vedge")
    for i in range(GRID):
        if top:
            image.putpixel((i, 0), OUTLINE)
            image.putpixel((i, 1), WALL_CAP_LIGHT)
        if bottom:
            image.putpixel((i, GRID - 1), OUTLINE)
            image.putpixel((i, GRID - 2), WALL_DARK)
        if left:
            image.putpixel((0, i), OUTLINE)
            image.putpixel((1, i), WALL_CAP_LIGHT)
        if right:
            image.putpixel((GRID - 1, i), OUTLINE)
            image.putpixel((GRID - 2, i), WALL_DARK)
    if kind == "inner":
        for x, y in ((0, 0), (GRID - 1, 0), (0, GRID - 1), (GRID - 1, GRID - 1)):
            image.putpixel((x, y), OUTLINE)
    if kind == "outer":
        for x, y in ((0, 0), (GRID - 1, 0), (0, GRID - 1), (GRID - 1, GRID - 1)):
            image.putpixel((x, y), (0, 0, 0, 0))
    return image


def wall_face(kind: str) -> Image.Image:
    """Lower half of a wall whose front is visible: cap on top, bricks below.
    `end` closes both sides, `mid` runs on."""
    image = wall_cap("hedge" if kind == "mid" else "outer")
    bricks(image, HALF)
    for x in range(GRID):
        image.putpixel((x, HALF), OUTLINE)
        image.putpixel((x, GRID - 1), OUTLINE)
    if kind == "end":
        for y in range(HALF, GRID):
            image.putpixel((0, y), OUTLINE)
            image.putpixel((GRID - 1, y), OUTLINE)
    return image


def window_overlay(face: bool, lit: bool) -> Image.Image:
    image = canvas()
    glass = WINDOW_LIT if lit else WINDOW_DIM
    if face:
        box(image, 6, HALF + 1, 17, GRID - 3, OUTLINE)
        box(image, 7, HALF + 2, 16, GRID - 4, glass)
        box(image, 11, HALF + 2, 12, GRID - 4, OUTLINE)
        if lit:
            box(image, 7, HALF + 2, 10, HALF + 2, MOON)
    else:
        box(image, 9, 4, 14, 19, OUTLINE)
        box(image, 10, 5, 13, 18, glass)
        box(image, 10, 11, 13, 11, OUTLINE)
        if lit:
            box(image, 10, 5, 10, 9, MOON)
    return image


def broken_window_overlay() -> Image.Image:
    """A window whose glass was smashed: a dark hole with shards left in
    the frame, low enough to climb through."""
    image = canvas()
    box(image, 6, HALF + 1, 17, GRID - 3, OUTLINE)
    box(image, 7, HALF + 2, 16, GRID - 4, rgb("#140c1c"))
    for x, y in [(7, HALF + 2), (8, HALF + 2), (7, HALF + 3), (16, HALF + 2),
                 (15, HALF + 2), (16, HALF + 3), (16, HALF + 4), (7, GRID - 4),
                 (8, GRID - 4), (16, GRID - 4)]:
        image.putpixel((x, y), WINDOW_DIM)
    image.putpixel((9, HALF + 2), MOON)
    image.putpixel((15, GRID - 4), MOON)
    return image


ROOF = rgb("#5a2a3a")
ROOF_LIGHT = rgb("#7a3a4a")
ROOF_DARK = rgb("#3a1a28")
WHITE = rgb("#d8d0e0")
EMBLEM_RED = rgb("#c0182a")
EMBLEM_BLUE = rgb("#4a6ad0")
EMBLEM_YELLOW = rgb("#f2c45a")

# Special buildings: (wall, wall light, wall dark, roof, roof light, roof
# dark, trim, flat roof). Houses keep the plum walls and red roofs.
SKINS: dict[str, tuple] = {
    "house": (WALL, WALL_LIGHT, WALL_DARK, ROOF, ROOF_LIGHT, ROOF_DARK, WALL_LIGHT, False),
    "city": (rgb("#3a3a4c"), rgb("#4c4c60"), rgb("#26263a"), rgb("#2a2834"), rgb("#363444"), rgb("#1e1c28"), rgb("#5a5a70"), True),
    "hospital": (rgb("#8a8698"), rgb("#a8a4b8"), rgb("#5e5a6e"), rgb("#4e4c5c"), rgb("#5e5c6e"), rgb("#3a3848"), WHITE, True),
    "police": (rgb("#23305a"), rgb("#33427a"), rgb("#151d3a"), rgb("#1e2440"), rgb("#2a3254"), rgb("#141830"), WHITE, True),
    "gas": (rgb("#7a1c28"), rgb("#9a2a36"), rgb("#4e1018"), rgb("#4a4a58"), rgb("#5a5a6a"), rgb("#363644"), EMBLEM_YELLOW, True),
    "school": (rgb("#6a4a24"), rgb("#86602e"), rgb("#4a3218"), rgb("#2e4a3a"), rgb("#3a5c48"), rgb("#1e3428"), EMBLEM_YELLOW, False),
    "motel": (rgb("#6a3a5e"), rgb("#844a74"), rgb("#4a2442"), rgb("#2a4a50"), rgb("#346066"), rgb("#1c3438"), rgb("#ff7ad0"), False),
    "military": (rgb("#3a4428"), rgb("#4a5634"), rgb("#262e1a"), rgb("#2e3622"), rgb("#3c462c"), rgb("#1e2416"), rgb("#6a7448"), True),
    "farm": (rgb("#6a1e1e"), rgb("#862a28"), rgb("#4a1212"), rgb("#4a3424"), rgb("#5c4230"), rgb("#33231a"), WHITE, False),
}


def roof(part: str, skin: str = "house") -> Image.Image:
    """Shingles of a gabled roof seen in 2.5D: the north slope catches the
    moonlight, the south one is in shade, the ridge runs between them.
    Flat roofs (hospital, police...) are gravel with a parapet line."""
    wall, wall_light, wall_dark, base_roof, light, dark, trim, flat = SKINS[skin]
    if flat:
        image = canvas(fill=base_roof)
        dither(image, dark, 0.3, 7 + len(part))
        speckle(image, [light], 18, 3 + len(part))
        if part == "ridge":
            box(image, 0, 11, GRID - 1, 12, dark)
        return image
    base = {"n": light, "s": base_roof, "ridge": light}[part]
    shade = {"n": base_roof, "s": dark, "ridge": base_roof}[part]
    image = canvas(fill=base)
    for y in range(GRID):
        row = y // 4
        for x in range(GRID):
            if y % 4 == 3 or ((x + (row % 2) * 3) % 6 == 5 and y % 4 != 0):
                image.putpixel((x, y), shade)
    if part == "ridge":
        box(image, 0, 10, GRID - 1, 13, WALL_CAP_LIGHT if skin == "house" else trim)
        box(image, 0, 14, GRID - 1, 14, OUTLINE)
        box(image, 0, 9, GRID - 1, 9, dark)
    return image


def emblem(skin: str) -> Image.Image:
    """The sign painted on a special building's roof, over its roof tile."""
    image = roof("ridge" if not SKINS[skin][7] else "n", skin)
    if skin == "hospital":
        box(image, 4, 4, 19, 19, WHITE)
        box(image, 10, 6, 13, 17, EMBLEM_RED)
        box(image, 6, 10, 17, 13, EMBLEM_RED)
    elif skin == "police":
        box(image, 3, 7, 20, 16, OUTLINE)
        box(image, 4, 8, 19, 15, EMBLEM_BLUE)
        for x in range(5, 19, 2):
            image.putpixel((x, 11), WHITE)
            image.putpixel((x + 1, 12), WHITE)
    elif skin == "gas":
        box(image, 9, 4, 14, 6, EMBLEM_YELLOW)
        box(image, 7, 7, 16, 19, EMBLEM_YELLOW)
        box(image, 9, 9, 14, 12, OUTLINE)
        box(image, 17, 9, 18, 16, OUTLINE)
    elif skin == "school":
        box(image, 4, 6, 19, 18, OUTLINE)
        box(image, 5, 7, 11, 17, WHITE)
        box(image, 12, 7, 18, 17, WHITE)
        box(image, 11, 7, 12, 17, EMBLEM_RED)
    elif skin == "motel":
        box(image, 5, 6, 18, 17, OUTLINE)
        for x0 in (6, 15):
            box(image, x0, 7, x0 + 2, 16, rgb("#ff7ad0"))
        box(image, 9, 8, 10, 11, rgb("#ff7ad0"))
        box(image, 13, 8, 14, 11, rgb("#ff7ad0"))
        box(image, 11, 11, 12, 13, rgb("#ff7ad0"))
    elif skin == "military":
        star = [(11, 4), (12, 4), (10, 8), (13, 8), (4, 9), (19, 9), (7, 12), (16, 12), (6, 18), (17, 18), (11, 14), (12, 14)]
        ImageDraw.Draw(image).polygon(
            [(11.5, 3), (14, 9), (20, 9), (15, 13), (17, 19), (11.5, 15), (6, 19), (8, 13), (3, 9), (9, 9)],
            fill=WHITE,
        )
        del star
    elif skin == "farm":
        box(image, 5, 5, 18, 18, WHITE)
        box(image, 6, 6, 17, 17, SKINS["farm"][0])
        for i in range(12):
            image.putpixel((6 + i, 6 + i), WHITE)
            image.putpixel((17 - i, 6 + i), WHITE)
    return image


def facade(kind: str, skin: str = "house") -> Image.Image:
    """Front wall of a whole building, one storey high."""
    wall, wall_light, wall_dark, *_rest = SKINS[skin]
    trim = SKINS[skin][6]
    image = canvas(fill=wall)
    bricks(image, 0, (wall, wall_light, wall_dark))
    if skin != "house":
        box(image, 0, 1, GRID - 1, 2, trim)
    box(image, 0, GRID - 2, GRID - 1, GRID - 1, OUTLINE)
    if kind.startswith("window"):
        lit = kind.endswith("lit")
        box(image, 6, 6, 17, 17, OUTLINE)
        box(image, 7, 7, 16, 16, WINDOW_LIT if lit else WINDOW_DIM)
        if lit:
            box(image, 7, 7, 16, 8, MOON)
            box(image, 7, 14, 16, 16, WINDOW_GLOW)
        box(image, 11, 7, 12, 16, OUTLINE)
        box(image, 7, 11, 16, 12, OUTLINE)
        box(image, 5, 18, 18, 19, wall_light)
    elif kind == "door-l":
        box(image, 2, 4, GRID - 1, GRID - 1, OUTLINE)
        box(image, 3, 5, GRID - 1, GRID - 1, rgb("#140c1c"))
    elif kind == "door-r":
        box(image, 0, 4, GRID - 3, GRID - 1, OUTLINE)
        box(image, 0, 5, GRID - 4, GRID - 1, rgb("#140c1c"))
    return image


def light_beam() -> Image.Image:
    """Light falling through a window, from the top edge downward: a
    widening, fading trapezoid made of dithered white (tinted and added in
    the game)."""
    image = canvas(GRID, GRID * 2)
    for y in range(GRID * 2):
        t = y / (GRID * 2 - 1)
        half = 5 + t * 6
        density = 0.95 * (1 - t) ** 1.3
        for x in range(GRID):
            if abs(x + 0.5 - GRID / 2) > half:
                continue
            if BAYER[y % 4][x % 4] / 16 < density:
                image.putpixel((x, y), (255, 255, 255, 255))
    return image


def quarters(name: str, image: Image.Image) -> dict:
    return {
        f"{name}-{corner}": (lambda x=x, y=y: image.crop((x, y, x + HALF, y + HALF)))
        for corner, (x, y) in QUARTERS.items()
    }


def stairs(up: bool) -> Image.Image:
    image = floor(11)
    box(image, 2, 1, 21, 22, OUTLINE)
    steps = 5
    for step in range(steps):
        y0 = 2 + step * 4
        shade = step if up else steps - 1 - step
        color = [FLOOR_DARK, FLOOR, FLOOR_LIGHT, WALL_LIGHT, MOON][shade]
        box(image, 3, y0, 20, y0 + 2, color)
        box(image, 3, y0 + 3, 20, y0 + 3, OUTLINE)
    arrow = MOON if not up else WINDOW_LIT
    tip = 9 if up else 15
    direction = -1 if up else 1
    for row in range(4):
        y = tip - direction * row
        box(image, 11 - row, y, 12 + row, y, arrow)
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


CABINET = rgb("#6a4434")
CABINET_LIGHT = rgb("#82563f")
CABINET_DARK = rgb("#4a2e26")
FRIDGE = rgb("#a8a8bc")
FRIDGE_LIGHT = rgb("#c8c4d8")
FRIDGE_DARK = rgb("#7a7890")
CRATE = rgb("#8a6444")
CRATE_DARK = rgb("#5e4230")
INSIDE = rgb("#140c14")
HANDLE = rgb("#f2c45a")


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


PLANK = rgb("#8a6444")
PLANK_LIGHT = rgb("#a27a52")
PLANK_DARK = rgb("#5e4230")
NAIL = rgb("#b8aec8")
METAL = rgb("#6a6276")
METAL_DARK = rgb("#4e4858")
FIRE = rgb("#f2c45a")
FIRE_HOT = rgb("#fff0b0")
FIRE_RED = rgb("#c0182a")
EMBER = rgb("#e07030")
BLUEPRINT = (255, 210, 60, 200)


def plank_h(image: Image.Image, x0: int, x1: int, y: int, height: int = 3) -> None:
    box(image, x0, y, x1, y + height - 1, PLANK)
    box(image, x0, y, x1, y, PLANK_LIGHT)
    box(image, x0, y + height - 1, x1, y + height - 1, PLANK_DARK)


def barricade() -> Image.Image:
    image = canvas(GRID, 24)
    for x in (4, 19):
        box(image, x, 5, x + 1, 21, PLANK_DARK)
    for i in range(10):
        image.putpixel((3 + i * 2, 6 + i), PLANK_DARK)
        image.putpixel((4 + i * 2, 6 + i), PLANK)
        image.putpixel((20 - i * 2, 6 + i), PLANK_DARK)
        image.putpixel((19 - i * 2, 6 + i), PLANK)
    plank_h(image, 1, 22, 9)
    plank_h(image, 2, 21, 15)
    for x in (3, 20):
        image.putpixel((x, 10), NAIL)
        image.putpixel((x, 16), NAIL)
    return with_shadow(image, 10)


def plank_wall() -> Image.Image:
    image = canvas(GRID, 32)
    for y in range(4, 30, 4):
        plank_h(image, 0, 23, y, 4)
    for x in (2, 21):
        box(image, x, 4, x + 1, 31, PLANK_DARK)
        for y in range(6, 30, 4):
            image.putpixel((x, y), NAIL)
    box(image, 9, 12, 14, 13, METAL)
    box(image, 9, 13, 14, 13, METAL_DARK)
    return outline(image)


def watchtower() -> Image.Image:
    image = canvas(GRID, 40)
    for x in (3, 19):
        box(image, x, 14, x + 1, 39, PLANK_DARK)
    for i in range(16):
        image.putpixel((4 + i, 22 + i // 2 if i < 16 else 0), PLANK_DARK)
        image.putpixel((19 - i, 22 + i // 2), PLANK_DARK)
    plank_h(image, 1, 22, 12, 4)
    box(image, 2, 4, 21, 11, PLANK_DARK)
    box(image, 3, 5, 20, 10, INSIDE)
    box(image, 3, 5, 20, 5, PLANK)
    for x in (2, 8, 15, 21):
        box(image, x, 4, x, 11, PLANK)
    box(image, 0, 1, 23, 3, FIRE_RED)
    box(image, 0, 3, 23, 3, rgb("#3a0610"))
    image.putpixel((11, 8), FIRE)
    return with_shadow(image, 10)


def workbench() -> Image.Image:
    image = canvas(GRID, 24)
    for x in (3, 19):
        box(image, x, 12, x + 1, 21, PLANK_DARK)
    plank_h(image, 1, 22, 9, 4)
    box(image, 2, 16, 21, 16, PLANK_DARK)
    box(image, 5, 5, 6, 8, METAL)
    box(image, 4, 5, 8, 5, METAL_DARK)
    box(image, 13, 6, 19, 8, METAL)
    box(image, 13, 6, 19, 6, NAIL)
    image.putpixel((10, 8), NAIL)
    image.putpixel((11, 8), NAIL)
    return with_shadow(image, 10)


def campfire(frame: int) -> Image.Image:
    image = canvas(GRID, 24)
    for i in range(12):
        image.putpixel((6 + i, 18 - i // 4), PLANK_DARK)
        image.putpixel((17 - i, 18 - i // 4), PLANK)
    for x, y in ((5, 19), (8, 20), (12, 20), (16, 20), (18, 19), (4, 17), (19, 17)):
        box(image, x, y, x + 1, y + 1, ROCK)
    flames = [(12, 9, 4, 6), (10, 12, 2, 3), (14, 11, 2, 4)]
    if frame:
        flames = [(11, 8, 3, 7), (14, 12, 2, 3), (9, 11, 2, 4)]
    for cx, cy, rx, ry in flames:
        blob(image, cx, cy + 3, rx, ry, FIRE_RED)
        blob(image, cx, cy + 4, max(1, rx - 1), max(1, ry - 2), FIRE)
    blob(image, 12 if not frame else 11, 15, 1.5, 2, FIRE_HOT)
    image.putpixel((7 + frame * 9, 5 + frame), EMBER)
    return with_shadow(image, 9)


def gate() -> Image.Image:
    """A swinging plank gate between two posts: the troop opens it, the
    dead have to break it."""
    image = canvas(GRID, 32)
    for x in (1, 21):
        box(image, x, 4, x + 2, 31, PLANK_DARK)
        box(image, x, 4, x + 2, 5, PLANK_LIGHT)
    for y in range(8, 28, 5):
        plank_h(image, 4, 19, y, 4)
    for i in range(15):
        image.putpixel((4 + i, 28 - i), PLANK_DARK)
    for y in (12, 24):
        box(image, 3, y, 5, y + 1, METAL)
    box(image, 15, 18, 17, 19, METAL)
    image.putpixel((16, 18), NAIL)
    return outline(image)


def stash() -> Image.Image:
    """The camp's storage: a big reinforced chest with a padlock."""
    image = canvas(GRID, 24)
    box(image, 2, 7, 21, 21, PLANK_DARK)
    box(image, 3, 8, 20, 20, PLANK)
    for y in (11, 15, 19):
        box(image, 3, y, 20, y, PLANK_DARK)
    box(image, 2, 7, 21, 9, METAL)
    box(image, 2, 7, 21, 7, METAL_DARK)
    for x in (2, 21):
        box(image, x, 7, x, 21, METAL_DARK)
    box(image, 10, 10, 13, 14, METAL)
    box(image, 11, 12, 12, 13, OUTLINE)
    box(image, 10, 9, 13, 9, METAL_DARK)
    return with_shadow(image, 9)


GARDEN_SOIL = rgb("#3a2a24")
GARDEN_SOIL_LIGHT = rgb("#4e3a30")
SPROUT = rgb("#5aa04a")
SPROUT_DARK = rgb("#3a6e34")
PUMPKIN = rgb("#d07a30")


def garden(stage: int) -> Image.Image:
    """Rows of a vegetable patch: freshly sown, growing, ready to pick."""
    image = canvas(GRID, GRID)
    box(image, 1, 3, 22, 22, PLANK_DARK)
    box(image, 2, 4, 21, 21, GARDEN_SOIL)
    for y in (7, 12, 17):
        box(image, 3, y, 20, y + 1, GARDEN_SOIL_LIGHT)
        for x in range(4, 20, 4):
            if stage == 0:
                image.putpixel((x, y), SPROUT_DARK)
            elif stage == 1:
                box(image, x, y - 2, x, y, SPROUT)
                image.putpixel((x - 1, y - 1), SPROUT_DARK)
                image.putpixel((x + 1, y - 2), SPROUT_DARK)
            else:
                box(image, x - 1, y - 3, x + 1, y - 1, SPROUT)
                box(image, x - 1, y, x + 1, y + 1, PUMPKIN)
    return outline(image)


def site() -> Image.Image:
    image = canvas(GRID, 24)
    for i in range(24):
        if i % 4 == 3:
            continue
        for x, y in ((i, 0), (i, 23), (0, i), (23, i)):
            image.putpixel((x, y), BLUEPRINT)
    for x, y in ((8, 14), (11, 12), (14, 15)):
        box(image, x, y, x + 3, y, PLANK)
        box(image, x, y + 1, x + 3, y + 1, PLANK_DARK)
    return image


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
    "wall-lit": lambda: wall("lit"),
    "wall-dim": lambda: wall("dim"),
    **{
        key: draw
        for kind in ("outer", "hedge", "vedge", "inner", "full")
        for key, draw in quarters(f"wq-{kind}", wall_cap(kind)).items()
    },
    **{
        key: draw
        for kind in ("mid", "end")
        for key, draw in quarters(f"wq-face-{kind}", wall_face(kind)).items()
    },
    "light-beam": light_beam,
    "roof-n": lambda: roof("n"),
    "roof-s": lambda: roof("s"),
    "roof-ridge": lambda: roof("ridge"),
    "facade-wall": lambda: facade("wall"),
    "facade-window-lit": lambda: facade("window-lit"),
    "facade-window-dim": lambda: facade("window-dim"),
    "facade-door-l": lambda: facade("door-l"),
    "facade-door-r": lambda: facade("door-r"),
    **{
        f"{part}-{skin}": (lambda part=part, skin=skin, draw=draw: draw(part, skin))
        for skin in SKINS
        if skin != "house"
        for part, draw in (
            ("roof-n", lambda p, k: roof("n", k)),
            ("roof-s", lambda p, k: roof("s", k)),
            ("roof-ridge", lambda p, k: roof("ridge", k)),
            ("facade-wall", lambda p, k: facade("wall", k)),
            ("facade-window-lit", lambda p, k: facade("window-lit", k)),
            ("facade-window-dim", lambda p, k: facade("window-dim", k)),
            ("facade-door-l", lambda p, k: facade("door-l", k)),
            ("facade-door-r", lambda p, k: facade("door-r", k)),
        )
    },
    **{
        f"roof-emblem-{skin}": (lambda skin=skin: emblem(skin))
        for skin in ("hospital", "police", "gas", "school", "motel", "military", "farm")
    },
    "window-face-lit": lambda: window_overlay(True, True),
    "window-face-dim": lambda: window_overlay(True, False),
    "window-face-broken": broken_window_overlay,
    "stairs-up": lambda: stairs(True),
    "stairs-down": lambda: stairs(False),
    "tree": tree,
    "pine": pine,
    "rock": rock,
    "cabinet": lambda: cabinet(False),
    "cabinet-open": lambda: cabinet(True),
    "fridge": lambda: fridge(False),
    "fridge-open": lambda: fridge(True),
    "crate": lambda: crate(False),
    "crate-open": lambda: crate(True),
    "barricade": barricade,
    "plank-wall": plank_wall,
    "watchtower": watchtower,
    "workbench": workbench,
    "gate": gate,
    "stash": stash,
    "garden-0": lambda: garden(0),
    "garden-1": lambda: garden(1),
    "garden-2": lambda: garden(2),
    "campfire-0": lambda: campfire(0),
    "campfire-1": lambda: campfire(1),
    "site": site,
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
                "animations": {
                    "water": [f"{NAME}-water-0", f"{NAME}-water-1"],
                    "campfire": [f"{NAME}-campfire-0", f"{NAME}-campfire-1"],
                },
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
