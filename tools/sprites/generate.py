"""Generates the character spritesheets and favicons of The Walk, Indeed.

Each character is drawn on a 24x24 pixel grid, outlined, then scaled x2 into
48x48 frames. Sheets have 3 walk frames (columns) for 4 directions (rows:
down, left, right, up), matching the Pixi spritesheet JSON written next to it.

Usage: python3 tools/sprites/generate.py
"""

from __future__ import annotations

import json
import random
from dataclasses import dataclass, replace
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
PUBLIC_DIR = ROOT / "public"

GRID = 24
SCALE = 2
FRAME = GRID * SCALE
DIRECTIONS = ["down", "left", "right", "up"]
FRAMES = 3

OUTLINE = (24, 16, 20, 255)
SHADOW = (0, 0, 0, 90)

Color = tuple[int, int, int, int]


def rgb(hex_color: str) -> Color:
    value = hex_color.lstrip("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16), 255)


def shade(color: Color, factor: float) -> Color:
    return (
        max(0, min(255, round(color[0] * factor))),
        max(0, min(255, round(color[1] * factor))),
        max(0, min(255, round(color[2] * factor))),
        color[3],
    )


@dataclass(frozen=True)
class Look:
    skin: Color
    hair: Color
    shirt: Color
    pants: Color
    shoes: Color
    hat: Color | None = None
    hat_brim: bool = False
    cap: bool = False
    vest: Color | None = None
    bare_arms: bool = False
    zombie: bool = False
    seed: int = 0


class Canvas:
    def __init__(self) -> None:
        self.pixels: dict[tuple[int, int], Color] = {}

    def put(self, x: int, y: int, color: Color) -> None:
        if 0 <= x < GRID and 0 <= y < GRID:
            self.pixels[(x, y)] = color

    def rect(self, x0: int, y0: int, x1: int, y1: int, color: Color) -> None:
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                self.put(x, y, color)

    def shaded_rect(self, x0: int, y0: int, x1: int, y1: int, color: Color) -> None:
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                factor = 1.0
                if x == x0:
                    factor = 1.15
                elif x == x1:
                    factor = 0.75
                if y == y1:
                    factor *= 0.85
                self.put(x, y, shade(color, factor))

    def mirrored(self) -> "Canvas":
        mirror = Canvas()
        for (x, y), color in self.pixels.items():
            mirror.pixels[(GRID - 1 - x, y)] = color
        return mirror

    def render(self) -> Image.Image:
        image = Image.new("RGBA", (GRID, GRID), (0, 0, 0, 0))

        for (x, y), _ in self.pixels.items():
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                neighbour = (x + dx, y + dy)
                if neighbour not in self.pixels and 0 <= neighbour[0] < GRID and 0 <= neighbour[1] < GRID:
                    image.putpixel(neighbour, OUTLINE)

        for (x, y), color in self.pixels.items():
            image.putpixel((x, y), color)

        shadow = Image.new("RGBA", (GRID, GRID), (0, 0, 0, 0))
        for x in range(7, 17):
            shadow.putpixel((x, 23), SHADOW)
        for x in range(9, 15):
            shadow.putpixel((x, 22), SHADOW)
        shadow.alpha_composite(image)

        return shadow.resize((FRAME, FRAME), Image.NEAREST)


def leg_offsets(frame: int) -> tuple[int, int]:
    """Vertical lift of the (left, right) legs for walk frames 0, 1, 2."""
    return [(1, 0), (0, 0), (0, 1)][frame]


def draw_legs_front(canvas: Canvas, look: Look, frame: int) -> None:
    left_lift, right_lift = leg_offsets(frame)
    for x0, lift in ((9, left_lift), (13, right_lift)):
        canvas.shaded_rect(x0, 18, x0 + 1, 20 - lift, look.pants)
        canvas.rect(x0, 21 - lift, x0 + 1, 21 - lift, look.shoes)


def draw_legs_side(canvas: Canvas, look: Look, frame: int) -> None:
    stride = [-2, 0, 2][frame]
    back = shade(look.pants, 0.7)
    canvas.rect(11 - stride // 2, 18, 12 - stride // 2, 20, back)
    canvas.rect(11 - stride // 2, 21, 12 - stride // 2, 21, shade(look.shoes, 0.7))
    canvas.shaded_rect(11 + stride // 2, 18, 12 + stride // 2, 20, look.pants)
    canvas.rect(11 + stride // 2, 21, 13 + stride // 2, 21, look.shoes)


def torso_color(look: Look, x: int, x0: int, x1: int) -> Color:
    if look.vest and (x <= x0 + 1 or x >= x1 - 1):
        return look.vest
    return look.shirt


def draw_torso(canvas: Canvas, look: Look, x0: int, x1: int) -> None:
    for x in range(x0, x1 + 1):
        color = torso_color(look, x, x0, x1)
        factor = 1.15 if x == x0 else 0.75 if x == x1 else 1.0
        for y in range(12, 18):
            canvas.put(x, y, shade(color, factor * (0.85 if y == 17 else 1.0)))

    if look.zombie:
        rng = random.Random(look.seed)
        blood = rgb("#6e1414")
        for _ in range(4):
            canvas.put(rng.randint(x0, x1), rng.randint(13, 17), blood)
        for _ in range(2):
            canvas.put(rng.randint(x0, x1), 17, (0, 0, 0, 0))


def arm_colors(look: Look) -> tuple[Color, Color]:
    sleeve = look.skin if look.bare_arms else look.shirt
    return sleeve, look.skin


def draw_arms_front(canvas: Canvas, look: Look, frame: int, facing_up: bool) -> None:
    sleeve, hand = arm_colors(look)
    if look.zombie and not facing_up:
        for x0 in (7, 15):
            canvas.shaded_rect(x0, 12, x0 + 1, 13, sleeve)
            canvas.rect(x0, 14, x0 + 1, 15, hand)
        return

    swing = [1, 0, -1][frame]
    for x0, offset in ((6, swing), (16, -swing)):
        canvas.shaded_rect(x0, 12 + max(0, offset), x0 + 1, 15 + max(0, offset), sleeve)
        canvas.rect(x0, 16 + max(0, offset), x0 + 1, 16 + max(0, offset), hand)


def draw_arm_side(canvas: Canvas, look: Look, frame: int) -> None:
    sleeve, hand = arm_colors(look)
    if look.zombie:
        canvas.shaded_rect(12, 12, 16, 13, sleeve)
        canvas.rect(17, 12, 18, 13, hand)
        return

    swing = [-1, 0, 1][frame]
    canvas.shaded_rect(11 + swing, 12, 12 + swing, 15, sleeve)
    canvas.rect(11 + swing, 16, 12 + swing, 16, hand)


def draw_head(canvas: Canvas, look: Look, direction: str, sway: int) -> None:
    x0, x1 = 7 + sway, 16 + sway
    skin = look.skin
    hair = look.hair

    for x in range(x0, x1 + 1):
        for y in range(3, 12):
            corner = (x in (x0, x1)) and y in (3, 11)
            if not corner:
                factor = 1.1 if x == x0 + 1 else 0.8 if x == x1 else 1.0
                canvas.put(x, y, shade(skin, factor))

    if direction == "up":
        canvas.rect(x0 + 1, 3, x1 - 1, 10, hair)
        canvas.rect(x0, 4, x1, 9, hair)
    elif direction == "down":
        canvas.rect(x0 + 1, 3, x1 - 1, 5, hair)
        canvas.rect(x0, 4, x0, 7, hair)
        canvas.rect(x1, 4, x1, 7, hair)
        eye = rgb("#e8e0c8") if look.zombie else rgb("#1c1418")
        pupil = rgb("#b01818") if look.zombie else eye
        canvas.put(x0 + 2, 8, eye)
        canvas.put(x1 - 2, 8, eye)
        if look.zombie:
            canvas.put(x0 + 2, 9, pupil)
            canvas.put(x1 - 2, 9, pupil)
            canvas.rect(x0 + 3, 10, x1 - 3, 10, rgb("#2a0c0c"))
        else:
            canvas.rect(x0 + 4, 10, x1 - 4, 10, shade(skin, 0.7))
    else:
        canvas.rect(x0 + 1, 3, x1 - 1, 5, hair)
        canvas.rect(x0, 4, x0 + 3, 9, hair)
        eye = rgb("#e8e0c8") if look.zombie else rgb("#1c1418")
        canvas.put(x1 - 2, 8, eye)
        canvas.put(x1 + 1, 9, shade(skin, 0.9))
        if look.zombie:
            canvas.put(x1 - 2, 9, rgb("#b01818"))
            canvas.rect(x1 - 2, 10, x1, 10, rgb("#2a0c0c"))

    if look.hat:
        canvas.rect(x0, 2, x1, 4, look.hat)
        canvas.rect(x0 + 1, 1, x1 - 1, 1, shade(look.hat, 1.15))
        if look.hat_brim:
            canvas.rect(x0 - 1, 5, x1 + 1, 5, shade(look.hat, 0.8))
        elif look.cap:
            if direction == "down":
                canvas.rect(x0 + 1, 5, x1 - 1, 5, shade(look.hat, 0.8))
            elif direction != "up":
                canvas.rect(x1 - 1, 5, x1 + 2, 5, shade(look.hat, 0.8))

    if look.zombie and direction != "up":
        rng = random.Random(look.seed + 7)
        canvas.put(rng.randint(x0 + 1, x1 - 1), rng.randint(6, 7), rgb("#5a2020"))


def draw_frame(look: Look, direction: str, frame: int) -> Canvas:
    canvas = Canvas()
    sway = 0
    if look.zombie:
        sway = [-1, 0, 1][frame] if direction in ("down", "up") else 0

    if direction in ("down", "up"):
        draw_legs_front(canvas, look, frame)
        draw_torso(canvas, look, 8, 15)
        draw_arms_front(canvas, look, frame, direction == "up")
        draw_head(canvas, look, direction, sway)
        return canvas

    draw_legs_side(canvas, look, frame)
    draw_torso(canvas, look, 9, 14)
    draw_head(canvas, look, "right", sway)
    draw_arm_side(canvas, look, frame)
    return canvas


def zombified(look: Look, seed: int) -> Look:
    def rot(color: Color) -> Color:
        grey = (color[0] + color[1] + color[2]) / 3
        return shade((round(grey * 0.6 + color[0] * 0.4), round(grey * 0.6 + color[1] * 0.4), round(grey * 0.55 + color[2] * 0.35), 255), 0.75)

    return replace(
        look,
        skin=rgb("#8fa37a"),
        hair=shade(look.hair, 0.8),
        shirt=rot(look.shirt),
        pants=rot(look.pants),
        shoes=rot(look.shoes),
        hat=None,
        hat_brim=False,
        cap=False,
        vest=rot(look.vest) if look.vest else None,
        zombie=True,
        seed=seed,
    )


def write_sheet(name: str, look: Look) -> None:
    sheet = Image.new("RGBA", (FRAME * FRAMES, FRAME * len(DIRECTIONS)), (0, 0, 0, 0))
    frames: dict[str, dict] = {}
    animations: dict[str, list[str]] = {}

    for row, direction in enumerate(DIRECTIONS):
        animation = []
        for column in range(FRAMES):
            if direction == "right":
                canvas = draw_frame(look, "left", column)
            elif direction == "left":
                canvas = draw_frame(look, "left", column).mirrored()
            else:
                canvas = draw_frame(look, direction, column)

            sheet.alpha_composite(canvas.render(), (column * FRAME, row * FRAME))

            frame_name = f"{name}-walk-{direction}-{column + 1}"
            frames[frame_name] = {
                "frame": {"x": column * FRAME, "y": row * FRAME, "w": FRAME, "h": FRAME},
                "sourceSize": {"w": FRAME, "h": FRAME},
                "spriteSourceSize": {"x": 0, "y": 0, "w": FRAME, "h": FRAME},
            }
            animation.append(frame_name)
        animations[f"walk-{direction}"] = animation

    sheet.save(SPRITES_DIR / f"{name}.png")
    (SPRITES_DIR / f"{name}.json").write_text(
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


def write_favicons(look: Look) -> None:
    head = Canvas()
    draw_head(head, look, "down", 0)
    image = head.render().crop((10, 0, 38, 28)).resize((32, 32), Image.NEAREST)
    background = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    background.alpha_composite(image)
    background.save(PUBLIC_DIR / "favicon.png")
    background.resize((180, 180), Image.NEAREST).save(PUBLIC_DIR / "apple-touch-icon.png")


SURVIVORS: dict[str, Look] = {
    "nick": Look(
        skin=rgb("#d9a27a"),
        hair=rgb("#4a2f1e"),
        shirt=rgb("#b89a62"),
        pants=rgb("#3a3a44"),
        shoes=rgb("#2a1c14"),
        hat=rgb("#6b4a2a"),
        hat_brim=True,
    ),
    "charles": Look(
        skin=rgb("#e6b48e"),
        hair=rgb("#6b4a2a"),
        shirt=rgb("#3f6b4a"),
        pants=rgb("#4a5a7a"),
        shoes=rgb("#d8d8d0"),
        hat=rgb("#8e2a2a"),
        cap=True,
    ),
    "larry": Look(
        skin=rgb("#c98f68"),
        hair=rgb("#2a1e18"),
        shirt=rgb("#7a7a72"),
        pants=rgb("#4a3f30"),
        shoes=rgb("#2a1c14"),
        vest=rgb("#5a4028"),
        bare_arms=True,
    ),
}

CIVILIANS: dict[str, Look] = {
    "office": Look(
        skin=rgb("#d9a27a"),
        hair=rgb("#3a2a20"),
        shirt=rgb("#d8d4c8"),
        pants=rgb("#2a2a34"),
        shoes=rgb("#1a1414"),
    ),
    "worker": Look(
        skin=rgb("#b07a56"),
        hair=rgb("#1a1414"),
        shirt=rgb("#d0702a"),
        pants=rgb("#3a4a6a"),
        shoes=rgb("#3a2a1a"),
    ),
    "jogger": Look(
        skin=rgb("#e8c0a0"),
        hair=rgb("#c8a050"),
        shirt=rgb("#a83a4a"),
        pants=rgb("#2a2a2a"),
        shoes=rgb("#e0e0e0"),
        bare_arms=True,
    ),
}


def main() -> None:
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)

    for index, (name, look) in enumerate(SURVIVORS.items()):
        write_sheet(name, look)
        write_sheet(f"{name}-zombie", zombified(look, 100 + index))

    for index, (name, look) in enumerate(CIVILIANS.items()):
        write_sheet(f"zombie-{name}", zombified(look, 200 + index))

    write_favicons(zombified(CIVILIANS["office"], 200))


if __name__ == "__main__":
    main()
