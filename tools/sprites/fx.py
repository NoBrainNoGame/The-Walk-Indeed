"""Generates the effect sheet (gore) and the UI icon sheet of The Walk, Indeed.

- public/assets/fx/gore.png|json: `head-explode` (7 frames), `splat`
  (3 blood decal variants) and `muzzle` (2 frames), 24x24 grids scaled x2.
- public/assets/ui/icons.png|json: 16x16 icons drawn from ASCII art with an
  automatic dark outline, shown x2 in the game. Frame names are prefixed
  with the sheet name ("icons-heart") to avoid Assets cache collisions.

Usage: python3 tools/sprites/fx.py
"""

from __future__ import annotations

import json
import math
import random
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FX_DIR = ROOT / "public" / "assets" / "fx"
UI_DIR = ROOT / "public" / "assets" / "ui"

Color = tuple[int, int, int, int]


def rgb(hex_color: str, alpha: int = 255) -> Color:
    value = int(hex_color.lstrip("#"), 16)
    return (value >> 16 & 255, value >> 8 & 255, value & 255, alpha)


OUTLINE = rgb("#181014")
BLOOD = rgb("#a01420")
BLOOD_LIGHT = rgb("#d0303a")
DARK_BLOOD = rgb("#5a0a10")
BONE = rgb("#e8dcc0")
FLESH = rgb("#b87868")
BRAIN = rgb("#d88a9a")
FLASH = rgb("#fff4c0")
FLASH_CORE = rgb("#ffd23c")


def write_sheet(directory: Path, name: str, rows: list[tuple[str, list[Image.Image]]], scale: int) -> None:
    size = rows[0][1][0].width * scale
    columns = max(len(images) for _, images in rows)
    sheet = Image.new("RGBA", (size * columns, size * len(rows)), (0, 0, 0, 0))
    frames: dict[str, dict] = {}
    animations: dict[str, list[str]] = {}

    for row, (animation, images) in enumerate(rows):
        names = []
        for column, image in enumerate(images):
            scaled = image.resize((size, size), Image.NEAREST)
            sheet.alpha_composite(scaled, (column * size, row * size))
            frame = f"{name}-{animation}" if len(images) == 1 else f"{name}-{animation}-{column + 1}"
            frames[frame] = {
                "frame": {"x": column * size, "y": row * size, "w": size, "h": size},
                "sourceSize": {"w": size, "h": size},
                "spriteSourceSize": {"x": 0, "y": 0, "w": size, "h": size},
            }
            names.append(frame)
        animations[animation] = names

    directory.mkdir(parents=True, exist_ok=True)
    sheet.save(directory / f"{name}.png")
    (directory / f"{name}.json").write_text(
        json.dumps(
            {
                "frames": frames,
                "animations": animations,
                "meta": {
                    "image": f"{name}.png",
                    "format": "RGBA8888",
                    "size": {"w": sheet.width, "h": sheet.height},
                    "scale": "1",
                },
            },
            indent=2,
        )
        + "\n"
    )


def blank(size: int = 24) -> Image.Image:
    return Image.new("RGBA", (size, size), (0, 0, 0, 0))


def dot(image: Image.Image, x: float, y: float, color: Color, size: int = 1) -> None:
    for dx in range(size):
        for dy in range(size):
            px, py = round(x) + dx, round(y) + dy
            if 0 <= px < image.width and 0 <= py < image.height:
                image.putpixel((px, py), color)


def disc(image: Image.Image, cx: float, cy: float, radius: float, color: Color) -> None:
    for x in range(image.width):
        for y in range(image.height):
            if (x - cx) ** 2 + (y - cy) ** 2 <= radius**2:
                image.putpixel((x, y), color)


def head_explosion() -> list[Image.Image]:
    rng = random.Random(42)
    particles = []
    for _ in range(34):
        angle = rng.uniform(0, math.tau)
        speed = rng.uniform(2.5, 6.5)
        color = rng.choice([BLOOD, BLOOD, BLOOD_LIGHT, DARK_BLOOD, BONE, FLESH, BRAIN])
        size = 2 if rng.random() < 0.3 else 1
        particles.append((angle, speed, color, size))

    frames = []

    swell = blank()
    disc(swell, 12, 12, 5.5, FLESH)
    disc(swell, 11, 11, 3, BRAIN)
    for x, y in ((9, 10), (10, 11), (14, 13), (15, 12), (12, 15), (12, 16)):
        dot(swell, x, y, BLOOD)
    frames.append(swell)

    burst = blank()
    disc(burst, 12, 12, 7, BLOOD)
    disc(burst, 12, 12, 5, BLOOD_LIGHT)
    disc(burst, 12, 12, 3, FLASH_CORE)
    disc(burst, 12, 12, 1.5, FLASH)
    for angle, _, color, size in particles[:14]:
        dot(burst, 12 + math.cos(angle) * 8, 12 + math.sin(angle) * 8, color, size)
    frames.append(burst)

    for step in range(2, 7):
        image = blank()
        t = step - 1
        keep = len(particles) - (step - 2) * 5
        if step <= 3:
            disc(image, 12, 12, 4 - step, BLOOD)
        for angle, speed, color, size in particles[:keep]:
            distance = speed * t * (1 - 0.08 * t)
            x = 12 + math.cos(angle) * distance
            y = 12 + math.sin(angle) * distance + 0.25 * t * t
            dot(image, x, y, color, size if step < 5 else 1)
        frames.append(image)

    return frames


def splat(seed: int) -> Image.Image:
    rng = random.Random(seed)
    image = blank()
    disc(image, 12, 12, rng.uniform(3, 4.5), DARK_BLOOD)
    disc(image, 12 + rng.uniform(-1, 1), 12 + rng.uniform(-1, 1), 2.5, BLOOD)
    for _ in range(9):
        angle = rng.uniform(0, math.tau)
        distance = rng.uniform(4, 10)
        dot(image, 12 + math.cos(angle) * distance, 12 + math.sin(angle) * distance, rng.choice([BLOOD, DARK_BLOOD]), rng.choice([1, 1, 2]))
    return image


def muzzle(frame: int) -> Image.Image:
    image = blank()
    if frame == 0:
        disc(image, 12, 12, 4, FLASH_CORE)
        disc(image, 12, 12, 2, FLASH)
        for dx in range(5, 10):
            dot(image, 12 + dx, 12, FLASH_CORE)
    else:
        disc(image, 12, 12, 2.5, FLASH_CORE)
        dot(image, 16, 12, FLASH_CORE)
    return image


PALETTE: dict[str, Color] = {
    "w": rgb("#f0e8d8"),
    "g": rgb("#8a8490"),
    "d": rgb("#4a4450"),
    "m": rgb("#c8c8d4"),
    "r": rgb("#c0182a"),
    "R": rgb("#6e1414"),
    "y": rgb("#ffd23c"),
    "o": rgb("#d08030"),
    "b": rgb("#8a5a34"),
    "B": rgb("#4a3020"),
    "s": rgb("#d9a27a"),
    "z": rgb("#8fa37a"),
    "Z": rgb("#5a6a4a"),
    "G": rgb("#4f7d45"),
    "c": rgb("#4ac0ff"),
    "p": rgb("#b8aec8"),
    "P": rgb("#7a6c8c"),
}

ICONS: dict[str, str] = {
    "knife": """
..........mw
.........mw.
........mw..
.......mw...
......mw....
.....mw.....
....bB......
...bB.......
..bB........
.bB.........
""",
    "machete": """
.........mmw
........mmw.
.......mmw..
......mmw...
.....mmw....
....mmw.....
...mmw......
..bB........
.bB.........
bB..........
""",
    "bat": """
..........bb
.........bbb
........bbb.
.......bbb..
......bbb...
.....bbb....
....bb......
...bb.......
..bb........
.BB.........
""",
    "axe": """
.....mmmm...
....mmmmmm..
....mmmbmm..
.....m.b....
......b.....
.....b......
....b.......
...b........
..b.........
.B..........
""",
    "pistol": """
............
.dddddddddd.
.dmmmmmmmmd.
.dddddddddd.
......dddd..
......dBBd..
.....dBBd...
.....dBBd...
.....dddd...
""",
    "fists": """
...ssss.....
..ssssss....
..s.s.s.s...
..ssssssss..
..ssssssss..
...ssssss...
...ssssss...
....ssss....
""",
    "pistolAmmo": """
..y...y...y.
.yyy.yyy.yyy
.ooo.ooo.ooo
.ooo.ooo.ooo
.ooo.ooo.ooo
.ooo.ooo.ooo
.ddd.ddd.ddd
""",
    "crowbar": """
..........rr
.........r.r
........r...
.......r....
......r.....
.....r......
....r.......
...r........
..r.........
.rr.........
""",
    "spear": """
...........m
..........mw
.........mm.
........b...
.......b....
......b.....
.....b......
....b.......
...b........
..B.........
""",
    "crossbow": """
.....b......
.....b......
..ddbbbdd...
.d...b...d..
d....b....d.
.....b......
.....bm.....
.....bb.....
.....BB.....
""",
    "shotgun": """
............
dddddddddb..
dmmmmmmmdbb.
dddddddddbbb
.......BBbbb
........BBbb
.........BBb
""",
    "rifle": """
............
.ddddddddddb
.dmmmmmmmmdb
.dddd.ddddbb
......dd.Bbb
..........BB
""",
    "shells": """
.rr..rr..rr.
.rr..rr..rr.
.rr..rr..rr.
.rr..rr..rr.
.yy..yy..yy.
.oo..oo..oo.
""",
    "rifleAmmo": """
.y...y...y..
.y...y...y..
yoy.yoy.yoy.
.o...o...o..
.o...o...o..
.o...o...o..
.d...d...d..
""",
    "bolts": """
m....m....m.
b....b....b.
b....b....b.
b....b....b.
b....b....b.
r....r....r.
""",
    "vegetables": """
....GG.G....
...GGGGG....
....oooo....
...oooooo...
...oooooo...
....oooo....
.....oo.....
""",
    "mapPiece": """
.wwwwwwww...
.wppwwwwww..
.wwwpwwrwww.
.wwwwppwwww.
..wwwwwpwww.
..wwrwwwppw.
..wwwwwwwww.
...wwwww.ww.
""",
    "cannedFood": """
..mmmmmmmm..
..gggggggg..
..rrrrrrrr..
..rwwrrwwr..
..rrrrrrrr..
..rrrrrrrr..
..gggggggg..
..mmmmmmmm..
""",
    "chips": """
...yyyyyy...
..yyyyyyyy..
..yyrrrryy..
..yrooooy...
..yyrrrryy..
..yyyyyyyy..
..yyyyyyyy..
...yyyyyy...
""",
    "soda": """
....mmmm....
...rrrrrr...
...rwwwwr...
...rrrrrr...
...rrwwrr...
...rrrrrr...
...rrrrrr...
....mmmm....
""",
    "bandage": """
...wwwwww...
..wwwwwwww..
..wwpwwpww..
..wwwwwwww..
..wwpwwpww..
..wwwwwwww..
...wwwwww...
""",
    "medkit": """
....dddd....
..wwwwwwww..
..wwwrrwww..
..wwwrrwww..
..wrrrrrrw..
..wrrrrrrw..
..wwwrrwww..
..wwwrrwww..
..wwwwwwww..
""",
    "planks": """
..bbbbbbbbb.
..bBbbbbbBb.
..bbbbbbbbb.
.bbbbbbbbb..
.bBbbbbbBb..
.bbbbbbbbb..
""",
    "nails": """
.mmm..mmm...
..m....m....
..m....m..mm
..m....m...m
..m....m...m
..m....m...m
.......m....
""",
    "scrap": """
.....gg.....
...ggmgg....
..gmmgdg.d..
..gdgggddg..
...dg.gmgg..
....d..gg...
""",
    "fuel": """
....ddd.....
...drrrrrr..
..rrrrrrrrr.
..rrwrrrrrr.
..rrrwrrrrr.
..rrrrwrrrr.
..rrrrrwrrr.
..rrrrrrrrr.
..rrrrrrrrr.
...ddddddd..
""",
    "spareParts": """
....gg......
...gmmg.....
..gmddmg....
..gmddmg..dd
...gmmg..dmd
....gg..dmd.
.......dmd..
......dmd...
......dd....
""",
    "heart": """
..rr...rr...
.rwrr.rrrr..
.rwrrrrrrr..
.rrrrrrrrr..
..rrrrrrr...
...rrrrr....
....rrr.....
.....r......
""",
    "food": """
......bbb...
.....bbbbb..
....bbbbbb..
....bbbbbb..
...wbbbbb...
..ww.bbb....
.ww.........
ww..........
""",
    "clock": """
....yyyy....
..yy....yy..
.y...d....y.
.y...d....y.
.y...ddd..y.
.y........y.
..yy....yy..
....yyyy....
""",
    "skull": """
...wwwwww...
..wwwwwwww..
..wddwwddw..
..wddwwddw..
..wwwwwwww..
...wwddww...
...w.ww.w...
""",
    "zombie": """
...ZZZZZZ...
..zzzzzzzz..
..zwrzzwrz..
..zzzzzzzz..
..zzRRRRzz..
...zzzzzz...
....zzzz....
""",
    "bag": """
....bbbb....
...b....b...
..bbbbbbbb..
..bbbBBbbb..
..bbbbbbbb..
..bbbbbbbb..
..bbbbbbbb..
...bbbbbb...
""",
    "bite": """
..r.r.r.r...
..rrrrrrrr..
............
............
..rrrrrrrr..
..r.r.r.r...
""",
    "blood": """
.....r......
.....r......
....rrr.....
...rrrrr....
...rrwrr....
...rrrrr....
....rrr.....
""",
    "bone": """
.ww......ww.
.www....www.
..wwwwwwww..
..wwwwwwww..
.www....www.
.ww......ww.
""",
    "panic": """
.....yy.....
.....yy.....
.....yy.....
.....yy.....
.....yy.....
............
.....yy.....
""",
    "fight": """
.m........m.
..m......m..
...m....m...
....m..m....
.....mm.....
....bmmb....
...bb..bb...
..bb....bb..
""",
    "task": """
...dyyyyy...
...dyyyyyy..
...dyyyyy...
...dy.......
...d........
...d........
...d........
..ddd.......
""",
    "watch": """
....wwww....
..wwwwwwww..
.wwwcccwwww.
.wwwcddcwww.
.wwwcccwwww.
..wwwwwwww..
....wwww....
""",
    "medic": """
....rrrr....
....rrrr....
..rrrrrrrr..
..rrrrrrrr..
....rrrr....
....rrrr....
""",
    "learn": """
.cccc..cccc.
.cwwc..cwwc.
.cwwcccwwwc.
.cwwwcwwwwc.
.cwwwcwwwwc.
.ccccccccccc
""",
    "follow": """
.....y......
.....yy.....
.yyyyyyy....
.yyyyyyyy...
.yyyyyyy....
.....yy.....
.....y......
""",
    "hold": """
..pppppppp..
..pPPPPPPp..
..pPPPPPPp..
..pPPPPPPp..
...pPPPPp...
....pPPp....
.....pp.....
""",
    "search": """
...wwww.....
..w....w....
..w....w....
..w....w....
...wwww.....
.......bb...
........bb..
.........bb.
""",
    "zzz": """
.....pppp...
.......p....
......pppp..
..pppp......
....p.......
...pppp.....
""",
    "auto": """
....y..y....
...yyyyyy...
..yyy..yyy..
..yy....yy..
..yyy..yyy..
...yyyyyy...
....y..y....
""",
    "pause": """
..pp...pp...
..pp...pp...
..pp...pp...
..pp...pp...
..pp...pp...
""",
    "weight": """
....dddd....
....d..d....
..dddddddd..
..dggggggd..
..dggggggd..
..dddddddd..
""",
    "lesson": """
..pppppppp..
.pppppppppp.
..pp.pp.pp..
..pp.pp.pp..
.pppppppppp.
""",
}


def icon(art: str) -> Image.Image:
    rows = [row for row in art.strip("\n").split("\n")]
    height = len(rows)
    width = max(len(row) for row in rows)
    image = blank(16)
    ox = (16 - width) // 2
    oy = (16 - height) // 2
    pixels: dict[tuple[int, int], Color] = {}
    for y, row in enumerate(rows):
        for x, char in enumerate(row):
            if char in PALETTE:
                pixels[(ox + x, oy + y)] = PALETTE[char]
    for (x, y) in pixels:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            neighbour = (x + dx, y + dy)
            if neighbour not in pixels and 0 <= neighbour[0] < 16 and 0 <= neighbour[1] < 16:
                image.putpixel(neighbour, OUTLINE)
    for (x, y), color in pixels.items():
        image.putpixel((x, y), color)
    return image


def main() -> None:
    write_sheet(
        FX_DIR,
        "gore",
        [
            ("head-explode", head_explosion()),
            ("splat", [splat(seed) for seed in (1, 2, 3)]),
            ("muzzle", [muzzle(0), muzzle(1)]),
        ],
        2,
    )
    write_sheet(UI_DIR, "icons", [(name, [icon(art)]) for name, art in ICONS.items()], 1)


if __name__ == "__main__":
    main()
