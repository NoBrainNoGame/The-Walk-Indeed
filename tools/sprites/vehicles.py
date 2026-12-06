"""Generates the vehicle sheet of The Walk, Indeed (seen from above).

- public/assets/vehicles/vehicles.png|json: `car`, `car-crushed`,
  `car-wreck`, `moto`, `moto-wreck`, `bike` and `horse` (2 walking frames),
  each facing right, left, down and up, drawn in the 3/4 view of the houses
  (top seen from above, south side standing) and standing on their shadow:
  the bottom of each frame is the near edge of the body. Light grey bodies
  are tinted in the game. Grids of 24 px per tile, scaled x2. Frame names
  are prefixed with the sheet name ("vehicles-car-right").

Usage: python3 tools/sprites/vehicles.py
"""

from __future__ import annotations

import json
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


def side_wheel(pen: Pen, cx: int, cy: int, flat: bool = False) -> None:
    if flat:
        pen.oval(cx - 4, cy - 2, cx + 4, cy + 4, TIRE)
        pen.box(cx - 1, cy, cx + 1, cy + 1, RUST_DARK)
        return
    pen.oval(cx - 4, cy - 4, cx + 4, cy + 4, TIRE)
    pen.oval(cx - 3, cy - 3, cx + 2, cy + 2, TIRE_LIGHT)
    pen.oval(cx - 2, cy - 2, cx + 2, cy + 2, HUB)
    pen.box(cx - 1, cy - 1, cx, cy, HUB_LIGHT)
    pen.dot(cx + 1, cy + 1, CHROME)


# Cars are drawn in the 3/4 view of the houses: the top of the body seen
# from above, its south side standing below. Facing right, 46x30.
def car_side(state: str) -> Image.Image:
    image = canvas(48, 30)
    pen = Pen(image)
    wreck = state == "wreck"
    light, body, mid, dark, deep = (
        (RUST_LIGHT, RUST, RUST, RUST_DARK, RUST_DARK)
        if wreck
        else (BODY_LIGHT, BODY, BODY_MID, BODY_DARK, BODY_DEEP)
    )
    glass, glass_mid = (BURN, BURN) if wreck else (GLASS, GLASS_MID)

    # Lower body: top surface (hood, deck), then the side panel.
    pen.poly([(4, 13), (43, 13), (46, 16), (46, 24), (2, 24), (2, 15)], mid)
    pen.box(4, 12, 43, 15, body)
    pen.box(5, 12, 42, 12, light)
    pen.box(3, 16, 45, 19, body)
    pen.box(3, 16, 45, 16, light)
    pen.box(2, 20, 46, 23, dark)
    pen.box(2, 24, 46, 24, deep)
    # Cabin: roof seen from above, windows on the side.
    pen.poly([(11, 13), (15, 5), (31, 5), (37, 13)], body)
    pen.box(16, 4, 30, 6, light)
    pen.box(16, 7, 30, 7, mid)
    pen.poly([(13, 12), (16, 8), (22, 8), (22, 12)], glass)
    pen.poly([(24, 12), (24, 8), (31, 8), (35, 12)], glass)
    if not wreck:
        pen.line([(17, 11), (19, 9)], glass_mid)
        pen.line([(26, 11), (28, 9)], glass_mid)
        pen.line([(27, 11), (29, 9)], GLASS_LIGHT)
        pen.line([(18, 11), (20, 9)], GLASS_LIGHT)
    pen.box(23, 8, 23, 12, mid)
    # Doors, handles, wheel arches.
    pen.box(23, 14, 23, 22, deep)
    pen.box(13, 14, 13, 22, dark)
    pen.box(34, 14, 34, 22, dark)
    pen.box(19, 17, 20, 17, deep)
    pen.box(29, 17, 30, 17, deep)
    for cx in (10, 37):
        pen.oval(cx - 6, 18, cx + 6, 30, deep)
    side_wheel(pen, 10, 24, flat=wreck)
    side_wheel(pen, 37, 24, flat=wreck)
    if not wreck:
        pen.box(45, 15, 46, 17, LIGHT)
        pen.dot(46, 15, LIGHT_HOT)
        pen.box(2, 15, 3, 17, TAIL)
        pen.box(44, 21, 46, 22, CHROME)
        pen.box(2, 21, 4, 22, CHROME)
    if state == "crushed":
        pen.poly([(38, 12), (44, 14), (46, 19), (43, 24), (39, 23)], CRUSH)
        for x, y in ((40, 15), (42, 18), (41, 21), (44, 17)):
            pen.box(x, y, x + 1, y, CRUSH_LIGHT)
        pen.line([(31, 8), (34, 11)], GLASS_LIGHT)
        pen.line([(33, 8), (30, 12)], GLASS_LIGHT)
    if wreck:
        for x, y in ((6, 15), (19, 18), (27, 14), (40, 17), (31, 21), (16, 6)):
            pen.box(x, y, x + 2, y + 1, BURN)
    return grounded(image, (1, 25, 47, 29))


def car_front(state: str, rear: bool) -> Image.Image:
    """Seen from the south (`rear`: its back) and from above, 24x46: the far
    end on top, the cabin, then the near end and its standing face."""
    image = canvas(24, 46)
    pen = Pen(image)
    wreck = state == "wreck"
    light, body, mid, dark, deep = (
        (RUST_LIGHT, RUST, RUST, RUST_DARK, RUST_DARK)
        if wreck
        else (BODY_LIGHT, BODY, BODY_MID, BODY_DARK, BODY_DEEP)
    )
    glass, glass_mid = (BURN, BURN) if wreck else (GLASS, GLASS_MID)

    for x0 in (0, 20):
        pen.box(x0, 4, x0 + 3, 11, TIRE)
        pen.box(x0, 30, x0 + 3, 40, TIRE)
        pen.box(x0 + 1, 32, x0 + 2, 38, TIRE_LIGHT)
    # Deck, shoulders and near end seen from above.
    pen.box(2, 1, 21, 35, mid)
    pen.box(3, 1, 20, 35, body)
    pen.box(3, 1, 20, 1, mid)
    # Far end: the trunk (or the hood) and its lid seam.
    far_end = 8 if rear else 7
    pen.box(5, 3, 18, 3, mid if rear else light)
    if rear:
        pen.box(11, 2, 12, far_end, mid)
    # Cabin: far glass, roof, near glass, side windows.
    near_glass = (24, 28) if rear else (23, 28)
    pen.box(4, far_end + 1, 19, near_glass[1], glass)
    pen.box(5, far_end + 1, 18, far_end + 3, glass)
    pen.box(5, far_end + 4, 18, near_glass[0] - 1, light)
    pen.box(6, far_end + 5, 17, near_glass[0] - 2, body)
    pen.box(6, near_glass[0] - 2, 17, near_glass[0] - 2, mid)
    pen.poly([(5, near_glass[0]), (18, near_glass[0]), (19, near_glass[1]), (4, near_glass[1])], glass)
    if not wreck:
        pen.line([(7, near_glass[1] - 1), (10, near_glass[0])], glass_mid)
        pen.line([(9, near_glass[1] - 1), (12, near_glass[0])], GLASS_LIGHT)
        pen.box(4, far_end + 4, 4, near_glass[0] - 2, glass_mid)
        pen.box(19, far_end + 4, 19, near_glass[0] - 2, glass_mid)
    # Near end: hood (or trunk) and its seam or crease.
    pen.box(3, near_glass[1] + 1, 20, near_glass[1] + 1, light)
    if rear:
        pen.box(4, 33, 19, 33, mid)
    else:
        pen.box(11, near_glass[1] + 2, 12, 34, mid)
    if not rear:
        pen.box(0, near_glass[0] + 1, 2, near_glass[0] + 2, body)
        pen.box(21, near_glass[0] + 1, 23, near_glass[0] + 2, body)
    # Standing face: lights, grille or plate, bumper.
    pen.box(2, 36, 21, 41, dark)
    pen.box(2, 36, 21, 36, mid)
    pen.box(2, 41, 21, 41, deep)
    pen.box(1, 42, 22, 43, CHROME)
    pen.box(1, 42, 22, 42, HUB)
    if rear:
        if not wreck:
            pen.box(3, 37, 6, 39, TAIL)
            pen.box(17, 37, 20, 39, TAIL)
            pen.box(3, 37, 4, 37, TAIL_HOT)
            pen.box(17, 37, 18, 37, TAIL_HOT)
        pen.box(9, 38, 14, 40, PLATE if not wreck else RUST_DARK)
    else:
        pen.box(8, 37, 15, 40, deep)
        for x in range(9, 15, 2):
            pen.box(x, 38, x, 39, CHROME)
        if not wreck:
            pen.box(3, 37, 6, 39, LIGHT)
            pen.box(17, 37, 20, 39, LIGHT)
            pen.box(3, 37, 4, 37, LIGHT_HOT)
            pen.box(17, 37, 18, 37, LIGHT_HOT)
    if state == "crushed" and not rear:
        pen.poly([(2, 31), (8, 29), (15, 30), (21, 28), (21, 42), (2, 42)], CRUSH)
        for x, y in ((4, 33), (9, 36), (15, 32), (18, 38), (6, 39), (12, 40)):
            pen.box(x, y, x + 2, y, CRUSH_LIGHT)
        pen.line([(6, 28), (12, 24)], GLASS_LIGHT)
        pen.line([(13, 28), (9, 24)], GLASS_LIGHT)
    if state == "crushed" and rear:
        pen.line([(6, 11), (12, 9)], GLASS_LIGHT)
    if wreck:
        for x, y in ((5, 16), (14, 19), (8, 31), (16, 4), (11, 38), (4, 6)):
            pen.box(x, y, x + 2, y + 1, BURN)
    return grounded(image, (0, 38, 23, 45))


def moto_side(wreck: bool) -> Image.Image:
    image = canvas(30, 24)
    pen = Pen(image)
    body, light, dark = (RUST, RUST_LIGHT, RUST_DARK) if wreck else (BODY, BODY_LIGHT, BODY_DARK)
    side_wheel(pen, 6, 17, flat=wreck)
    side_wheel(pen, 23, 17, flat=wreck)
    # Frame, fork, engine and exhaust.
    pen.line([(6, 17), (12, 12)], CHROME)
    pen.line([(23, 17), (20, 8)], CHROME)
    pen.line([(22, 17), (19, 8)], HUB)
    pen.box(11, 13, 17, 17, ENGINE)
    pen.box(12, 14, 13, 15, HUB)
    pen.line([(10, 18), (2, 15)], HUB_LIGHT if not wreck else RUST_DARK)
    pen.line([(10, 19), (3, 16)], CHROME)
    # Tank, seat, tail.
    pen.poly([(13, 9), (19, 8), (20, 12), (13, 13)], body)
    pen.box(14, 8, 18, 8, light)
    pen.box(13, 12, 19, 12, dark)
    pen.poly([(4, 10), (13, 9), (13, 12), (5, 12)], SEAT)
    pen.box(6, 9, 12, 9, SEAT_LIGHT)
    pen.poly([(1, 9), (5, 9), (5, 12), (2, 11)], body)
    # Bars, headlight.
    pen.line([(19, 7), (17, 4)], CHROME)
    pen.box(16, 4, 17, 4, TIRE)
    pen.box(20, 7, 22, 9, body)
    if not wreck:
        pen.box(23, 7, 23, 9, LIGHT)
        pen.dot(23, 7, LIGHT_HOT)
        pen.dot(1, 10, TAIL)
    else:
        pen.box(9, 10, 11, 11, BURN)
        pen.box(15, 10, 16, 11, BURN)
    return grounded(image, (1, 19, 28, 23))


def moto_front(wreck: bool, rear: bool) -> Image.Image:
    image = canvas(14, 30)
    pen = Pen(image)
    body, light, dark = (RUST, RUST_LIGHT, RUST_DARK) if wreck else (BODY, BODY_LIGHT, BODY_DARK)
    # Far wheel above, near wheel below (seen from above and the south).
    pen.box(6, 1, 7, 6, TIRE)
    pen.box(5, 20, 8, 27, TIRE)
    pen.box(6, 21, 7, 26, TIRE_LIGHT)
    # Seat and tail on the far half, tank and bars near.
    pen.box(5, 5, 8, 12, SEAT if not rear else body)
    pen.box(4, 12, 9, 18, body if not rear else SEAT)
    pen.box(5, 12, 8, 12, light)
    pen.box(4, 16, 9, 18, dark)
    pen.box(3, 14, 10, 15, ENGINE)
    pen.box(0, 10 if not rear else 4, 13, 10 if not rear else 4, CHROME)
    pen.box(0, 9 if not rear else 3, 1, 10 if not rear else 4, TIRE)
    pen.box(12, 9 if not rear else 3, 13, 10 if not rear else 4, TIRE)
    if rear:
        pen.box(5, 17, 8, 19, body)
        if not wreck:
            pen.box(5, 18, 8, 18, TAIL)
        pen.box(10, 15, 11, 20, CHROME)
    else:
        pen.box(4, 18, 9, 21, body)
        if not wreck:
            pen.box(5, 19, 8, 20, LIGHT)
            pen.dot(5, 19, LIGHT_HOT)
    if wreck:
        pen.box(5, 7, 7, 8, BURN)
        pen.box(6, 15, 8, 16, BURN)
    return grounded(image, (2, 25, 11, 29))


def bike_side() -> Image.Image:
    image = canvas(28, 22)
    pen = Pen(image)
    for cx in (6, 21):
        pen.oval(cx - 5, 10, cx + 5, 20, TIRE)
        pen.oval(cx - 4, 11, cx + 4, 19, (0, 0, 0, 0))
        pen.line([(cx - 3, 15), (cx + 3, 15)], HUB)
        pen.line([(cx, 12), (cx, 18)], HUB)
        pen.dot(cx, 15, HUB_LIGHT)
    pen.line([(6, 15), (11, 9)], BODY)
    pen.line([(6, 15), (13, 15)], BODY)
    pen.line([(13, 15), (19, 9)], BODY)
    pen.line([(11, 9), (19, 9)], BODY_LIGHT)
    pen.line([(11, 9), (13, 15)], BODY_DARK)
    pen.line([(19, 9), (21, 15)], CHROME)
    pen.line([(11, 9), (10, 7)], CHROME)
    pen.box(8, 6, 12, 6, SEAT)
    pen.line([(19, 9), (18, 5)], CHROME)
    pen.box(17, 5, 20, 5, TIRE)
    pen.box(12, 15, 14, 16, ENGINE)
    return grounded(image, (1, 17, 26, 21))


def bike_front(rear: bool) -> Image.Image:
    image = canvas(12, 26)
    pen = Pen(image)
    pen.box(5, 1, 6, 7, TIRE)
    pen.box(5, 16, 6, 23, TIRE)
    pen.box(5, 7, 6, 16, BODY)
    pen.box(5, 7, 5, 16, BODY_LIGHT)
    pen.box(4, 6 if not rear else 14, 7, 7 if not rear else 15, SEAT)
    bar = 13 if not rear else 4
    pen.box(0, bar, 11, bar, CHROME)
    pen.box(0, bar - 1, 1, bar, TIRE)
    pen.box(10, bar - 1, 11, bar, TIRE)
    if rear:
        pen.dot(5, 16, TAIL)
    return grounded(image, (2, 21, 9, 25))


def horse_side(frame: int) -> Image.Image:
    image = canvas(34, 30)
    pen = Pen(image)
    stride = 2 if frame == 0 else -2
    # Far legs (darker), body, then near legs.
    for x, shift in ((9, -stride), (24, stride)):
        pen.box(x + shift, 18, x + shift + 1, 26, HORSE_DEEP)
    pen.oval(5, 9, 28, 20, HORSE)
    pen.box(9, 9, 24, 10, HORSE_LIGHT)
    pen.box(8, 18, 25, 19, HORSE_DARK)
    for x, shift in ((7, stride), (22, -stride)):
        pen.box(x + shift, 18, x + shift + 2, 26, HORSE_DARK)
        pen.box(x + shift, 25, x + shift + 2, 26, MANE)
    # Neck and head.
    pen.poly([(23, 12), (26, 4), (30, 4), (29, 14)], HORSE)
    pen.poly([(26, 2), (32, 4), (33, 8), (31, 9), (27, 6)], HORSE)
    pen.box(31, 7, 33, 8, HORSE_DARK)
    pen.dot(29, 4, EYE)
    pen.box(26, 0, 27, 2, HORSE_DARK)
    pen.poly([(22, 12), (25, 2), (26, 2), (24, 12)], MANE)
    pen.line([(23, 11), (25, 4)], MANE_LIGHT)
    # Tail.
    pen.poly([(5, 11), (2, 13), (1, 21), (3, 21), (5, 15)], MANE)
    pen.line([(3, 14), (2, 19)], MANE_LIGHT)
    # Saddle and blanket.
    pen.box(12, 8, 19, 14, SADDLE_DARK)
    pen.box(13, 8, 18, 9, SADDLE)
    pen.box(15, 14, 15, 17, SEAT)
    pen.box(14, 17, 16, 17, CHROME)
    return grounded(image, (3, 24, 32, 29))


def horse_front(frame: int, rear: bool) -> Image.Image:
    image = canvas(18, 32)
    pen = Pen(image)
    stride = 1 if frame == 0 else -1
    # Far legs first, then the body seen from above and the near legs.
    for x, shift in ((5, stride), (11, -stride)):
        pen.box(x, 2 + shift, x + 1, 7 + shift, HORSE_DEEP)
    pen.oval(3, 4, 14, 24, HORSE)
    pen.box(6, 5, 11, 22, HORSE_LIGHT)
    pen.box(7, 5, 10, 22, HORSE)
    pen.box(5, 9, 12, 16, SADDLE_DARK)
    pen.box(6, 10, 11, 15, SADDLE)
    for x, shift in ((4, -stride), (11, stride)):
        pen.box(x, 20 + shift, x + 2, 28 + shift, HORSE_DARK)
        pen.box(x, 27 + shift, x + 2, 28 + shift, MANE)
    if rear:
        pen.box(5, 0, 12, 4, HORSE)
        pen.box(7, 0, 10, 0, HORSE_DARK)
        pen.poly([(7, 21), (10, 21), (11, 28), (6, 28)], MANE)
        pen.line([(8, 22), (8, 27)], MANE_LIGHT)
    else:
        pen.box(6, 18, 11, 25, HORSE)
        pen.box(6, 25, 11, 28, HORSE_DARK)
        pen.box(7, 27, 10, 28, HORSE_DEEP)
        pen.dot(6, 21, EYE)
        pen.dot(11, 21, EYE)
        pen.box(5, 16, 6, 18, HORSE_DARK)
        pen.box(11, 16, 12, 18, HORSE_DARK)
        pen.box(8, 13, 9, 20, MANE)
    return grounded(image, (2, 26, 15, 31))


def flip(image: Image.Image) -> Image.Image:
    return image.transpose(Image.FLIP_LEFT_RIGHT)


def views(side: Image.Image, front: Image.Image, back: Image.Image) -> dict[str, Image.Image]:
    return {"right": side, "left": flip(side), "down": front, "up": back}


SPRITES = {
    "car": lambda: views(car_side(""), car_front("", False), car_front("", True)),
    "car-crushed": lambda: views(
        car_side("crushed"), car_front("crushed", False), car_front("crushed", True)
    ),
    "car-wreck": lambda: views(
        car_side("wreck"), car_front("wreck", False), car_front("wreck", True)
    ),
    "moto": lambda: views(moto_side(False), moto_front(False, False), moto_front(False, True)),
    "moto-wreck": lambda: views(moto_side(True), moto_front(True, False), moto_front(True, True)),
    "bike": lambda: views(bike_side(), bike_front(False), bike_front(True)),
    "horse-0": lambda: views(horse_side(0), horse_front(0, False), horse_front(0, True)),
    "horse-1": lambda: views(horse_side(1), horse_front(1, False), horse_front(1, True)),
}


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    images: dict[str, Image.Image] = {}
    for name, draw in SPRITES.items():
        for direction, image in draw().items():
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
