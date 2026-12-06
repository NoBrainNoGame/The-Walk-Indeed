"""Generates the character spritesheets and favicons of The Walk, Indeed.

Each character is drawn on a 24x24 pixel grid, outlined, then scaled x2 into
48x48 frames. A sheet holds, for 4 directions (down, left, right, up), 3
frames of each gait: `walk`, `walk-noarm` (lost an arm), `walk-noleg` (lost a
leg, hops) and `crawl`; then the poses on the ground: `lying` (wounded or
unconscious), `agony` (3 twitching frames), `dead` and `dead-headless`.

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
GAITS = ["walk", "walk-noarm", "walk-noleg", "crawl"]
POSES = {"lying": 1, "agony": 3, "dead": 1, "dead-headless": 1}

OUTLINE = (24, 16, 20, 255)
SHADOW = (0, 0, 0, 90)
BLOOD = (110, 20, 20, 255)
DARK_BLOOD = (70, 10, 14, 255)
STUMP = (150, 28, 28, 255)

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
        self.underlay: dict[tuple[int, int], Color] = {}
        self.shadow = True

    def pool(self, cx: int, cy: int, rx: int, ry: int, seed: int) -> None:
        """Blood pool drawn under the body, without outline."""
        rng = random.Random(seed)
        for x in range(cx - rx - 1, cx + rx + 2):
            for y in range(cy - ry - 1, cy + ry + 2):
                d = ((x - cx) / (rx + 0.5)) ** 2 + ((y - cy) / (ry + 0.5)) ** 2
                if d <= 1 or (d <= 1.4 and rng.random() < 0.35):
                    if 0 <= x < GRID and 0 <= y < GRID:
                        self.underlay[(x, y)] = DARK_BLOOD if d > 0.6 else BLOOD

    def shifted(self, dy: int) -> "Canvas":
        moved = Canvas()
        moved.shadow = self.shadow
        moved.underlay = dict(self.underlay)
        for (x, y), color in self.pixels.items():
            moved.put(x, y + dy, color)
        return moved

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
        mirror.shadow = self.shadow
        for (x, y), color in self.pixels.items():
            mirror.pixels[(GRID - 1 - x, y)] = color
        for (x, y), color in self.underlay.items():
            mirror.underlay[(GRID - 1 - x, y)] = color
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
        if self.shadow:
            for x in range(7, 17):
                shadow.putpixel((x, 23), SHADOW)
            for x in range(9, 15):
                shadow.putpixel((x, 22), SHADOW)
        for (x, y), color in self.underlay.items():
            shadow.putpixel((x, y), color)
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


def stump(canvas: Canvas, x0: int, y: int, sleeve: Color) -> None:
    canvas.shaded_rect(x0, y, x0 + 1, y + 1, sleeve)
    canvas.rect(x0, y + 2, x0 + 1, y + 2, STUMP)


def draw_arms_front(canvas: Canvas, look: Look, frame: int, facing_up: bool, no_arm: bool = False) -> None:
    sleeve, hand = arm_colors(look)
    missing = (6 if facing_up else 16) if no_arm else None
    if look.zombie and not facing_up:
        for x0 in (7, 15):
            if missing is not None and abs(x0 - missing) <= 1:
                stump(canvas, x0, 12, sleeve)
                continue
            canvas.shaded_rect(x0, 12, x0 + 1, 13, sleeve)
            canvas.rect(x0, 14, x0 + 1, 15, hand)
        return

    swing = [1, 0, -1][frame]
    for x0, offset in ((6, swing), (16, -swing)):
        if x0 == missing:
            stump(canvas, x0, 12, sleeve)
            continue
        canvas.shaded_rect(x0, 12 + max(0, offset), x0 + 1, 15 + max(0, offset), sleeve)
        canvas.rect(x0, 16 + max(0, offset), x0 + 1, 16 + max(0, offset), hand)


def draw_arm_side(canvas: Canvas, look: Look, frame: int, no_arm: bool = False) -> None:
    sleeve, hand = arm_colors(look)
    if no_arm:
        stump(canvas, 11, 12, sleeve)
        return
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


def draw_one_leg_front(canvas: Canvas, look: Look, facing_up: bool) -> None:
    kept, lost = (13, 9) if facing_up else (9, 13)
    canvas.shaded_rect(kept, 18, kept + 1, 20, look.pants)
    canvas.rect(kept, 21, kept + 1, 21, look.shoes)
    canvas.shaded_rect(lost, 18, lost + 1, 18, look.pants)
    canvas.rect(lost, 19, lost + 1, 19, STUMP)


def draw_one_leg_side(canvas: Canvas, look: Look) -> None:
    canvas.shaded_rect(11, 18, 12, 20, look.pants)
    canvas.rect(11, 21, 13, 21, look.shoes)
    canvas.rect(13, 18, 14, 18, shade(look.pants, 0.7))
    canvas.put(14, 19, STUMP)


def draw_frame(look: Look, direction: str, frame: int, gait: str = "walk") -> Canvas:
    if gait == "crawl":
        return draw_crawl(look, direction, frame)

    canvas = Canvas()
    no_arm = gait == "walk-noarm"
    no_leg = gait == "walk-noleg"
    sway = 0
    if look.zombie:
        sway = [-1, 0, 1][frame] if direction in ("down", "up") else 0

    if direction in ("down", "up"):
        if no_leg:
            draw_one_leg_front(canvas, look, direction == "up")
        else:
            draw_legs_front(canvas, look, frame)
        draw_torso(canvas, look, 8, 15)
        draw_arms_front(canvas, look, frame, direction == "up", no_arm)
        draw_head(canvas, look, direction, sway)
    else:
        if no_leg:
            draw_one_leg_side(canvas, look)
        else:
            draw_legs_side(canvas, look, frame)
        draw_torso(canvas, look, 9, 14)
        draw_head(canvas, look, "right", sway)
        draw_arm_side(canvas, look, frame, no_arm)

    if no_leg:
        return canvas.shifted([0, -1, 0][frame])
    return canvas


def draw_crawl(look: Look, direction: str, frame: int) -> Canvas:
    """Prone body dragging itself forward with the arms."""
    canvas = Canvas()
    canvas.shadow = False
    sleeve, hand = arm_colors(look)
    reach = [0, 2, 1][frame]

    if direction == "down":
        canvas.rect(9, 3, 10, 8, look.pants)
        canvas.rect(13, 4, 14, 8, look.pants)
        canvas.rect(9, 2, 10, 2, look.shoes)
        canvas.rect(13, 3, 14, 3, look.shoes)
        canvas.shaded_rect(8, 9, 15, 15, look.shirt)
        canvas.rect(6, 13, 7, 16 + reach, sleeve)
        canvas.rect(6, 17 + reach, 7, 17 + reach, hand)
        canvas.rect(16, 13, 17, 18 - reach, sleeve)
        canvas.rect(16, 19 - reach, 17, 19 - reach, hand)
        canvas.rect(8, 15, 15, 21, look.hair)
        canvas.rect(9, 20, 14, 21, shade(look.skin, 0.9))
        eye = rgb("#e8e0c8") if look.zombie else rgb("#1c1418")
        canvas.put(10, 21, eye)
        canvas.put(13, 21, eye)
    elif direction == "up":
        canvas.rect(9, 15, 10, 20, look.pants)
        canvas.rect(13, 15, 14, 19, look.pants)
        canvas.rect(9, 21, 10, 21, look.shoes)
        canvas.rect(13, 20, 14, 20, look.shoes)
        canvas.shaded_rect(8, 8, 15, 14, look.shirt)
        canvas.rect(6, 7 - reach, 7, 10, sleeve)
        canvas.rect(6, 6 - reach, 7, 6 - reach, hand)
        canvas.rect(16, 5 + reach, 17, 10, sleeve)
        canvas.rect(16, 4 + reach, 17, 4 + reach, hand)
        canvas.rect(8, 2, 15, 8, look.hair)
    else:
        canvas.rect(2, 16, 8, 17, look.pants)
        canvas.rect(3, 18, 8, 19, shade(look.pants, 0.75))
        canvas.rect(1, 16, 1, 17, look.shoes)
        canvas.shaded_rect(9, 14, 15, 19, look.shirt)
        canvas.rect(16, 13, 21, 19, look.skin)
        canvas.rect(16, 13, 18, 19, look.hair)
        canvas.rect(16, 13, 21, 14, look.hair)
        eye = rgb("#e8e0c8") if look.zombie else rgb("#1c1418")
        canvas.put(20, 16, eye)
        canvas.rect(14, 20, 18 + reach, 20, sleeve)
        canvas.rect(19 + reach, 20, 20 + reach, 20, hand)

    if look.zombie:
        rng = random.Random(look.seed + frame)
        for _ in range(3):
            x, y = rng.choice(list(canvas.pixels))
            canvas.put(x, y, rgb("#6e1414"))
    return canvas


def draw_lying(look: Look, pose: str, frame: int) -> Canvas:
    """Body on its back, head on the left, seen from above."""
    canvas = Canvas()
    canvas.shadow = False
    sleeve, hand = arm_colors(look)
    headless = pose == "dead-headless"
    twitch = [0, 1, -1][frame] if pose == "agony" else 0

    if pose == "dead":
        canvas.pool(12, 17, 8, 5, look.seed + 3)
    elif headless:
        canvas.pool(7, 14, 7, 5, look.seed + 5)
        for x, y in ((1, 10), (2, 19), (4, 8), (1, 15), (3, 21)):
            canvas.underlay[(x, y)] = BLOOD
    elif pose == "agony":
        canvas.pool(11, 16, 4, 2, look.seed + 9)

    canvas.rect(16, 12, 21, 13, look.pants)
    canvas.rect(16, 15 + max(0, twitch), 21, 16 + max(0, twitch), shade(look.pants, 0.85))
    canvas.rect(22, 12, 22, 13, look.shoes)
    canvas.rect(22, 15 + max(0, twitch), 22, 16 + max(0, twitch), look.shoes)
    canvas.shaded_rect(9, 11, 15, 17, look.shirt)
    if look.vest:
        canvas.rect(9, 11, 15, 11, look.vest)
        canvas.rect(9, 17, 15, 17, look.vest)
    canvas.rect(9, 9 - twitch, 13, 10 - twitch, sleeve)
    canvas.rect(8, 8 - twitch, 8, 9 - twitch, hand)
    canvas.rect(10, 18, 14, 19, sleeve)
    canvas.rect(15, 19 + abs(twitch), 15, 20 + abs(twitch), hand)

    if headless:
        canvas.rect(7, 13, 8, 15, STUMP)
        canvas.put(6, 14, BLOOD)
    else:
        hy = 11 + (1 if pose == "agony" and frame == 2 else 0)
        canvas.rect(2, hy, 8, hy + 6, look.skin)
        canvas.rect(2, hy, 3, hy + 6, look.hair)
        canvas.rect(2, hy, 8, hy, look.hair)
        if pose in ("dead", "lying"):
            mark = rgb("#1c1418")
            if pose == "dead":
                canvas.put(5, hy + 2, mark)
                canvas.put(5, hy + 4, mark)
                canvas.put(6, hy + 3, BLOOD)
            else:
                canvas.rect(5, hy + 2, 5, hy + 2, shade(look.skin, 0.6))
                canvas.rect(5, hy + 4, 5, hy + 4, shade(look.skin, 0.6))
        else:
            canvas.put(5, hy + 2, rgb("#e8e0c8"))
            canvas.put(5, hy + 4, rgb("#e8e0c8"))
            canvas.rect(7, hy + 2, 7, hy + 4, rgb("#2a0c0c"))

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
    rows: list[tuple[str, list[Canvas]]] = []

    for gait in GAITS:
        for direction in DIRECTIONS:
            canvases = []
            for column in range(FRAMES):
                if direction == "right":
                    canvas = draw_frame(look, "left", column, gait)
                elif direction == "left":
                    canvas = draw_frame(look, "left", column, gait).mirrored()
                else:
                    canvas = draw_frame(look, direction, column, gait)
                canvases.append(canvas)
            rows.append((f"{gait}-{direction}", canvases))

    for pose, count in POSES.items():
        rows.append((pose, [draw_lying(look, pose, frame) for frame in range(count)]))

    columns = max(len(canvases) for _, canvases in rows)
    sheet = Image.new("RGBA", (FRAME * columns, FRAME * len(rows)), (0, 0, 0, 0))
    frames: dict[str, dict] = {}
    animations: dict[str, list[str]] = {}

    for row, (animation_name, canvases) in enumerate(rows):
        animation = []
        for column, canvas in enumerate(canvases):
            sheet.alpha_composite(canvas.render(), (column * FRAME, row * FRAME))
            frame_name = f"{name}-{animation_name}-{column + 1}"
            frames[frame_name] = {
                "frame": {"x": column * FRAME, "y": row * FRAME, "w": FRAME, "h": FRAME},
                "sourceSize": {"w": FRAME, "h": FRAME},
                "spriteSourceSize": {"x": 0, "y": 0, "w": FRAME, "h": FRAME},
            }
            animation.append(frame_name)
        animations[animation_name] = animation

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
    "glen": Look(
        skin=rgb("#e0b088"),
        hair=rgb("#141018"),
        shirt=rgb("#c03a2a"),
        pants=rgb("#3a4a6a"),
        shoes=rgb("#d8d8d0"),
        hat=rgb("#2a4a8a"),
        cap=True,
    ),
    "michelle": Look(
        skin=rgb("#6e4630"),
        hair=rgb("#1e1612"),
        shirt=rgb("#4a4a3a"),
        pants=rgb("#2a2a30"),
        shoes=rgb("#2a1c14"),
        vest=rgb("#6a5a3a"),
    ),
    "herschel": Look(
        skin=rgb("#e8bfa0"),
        hair=rgb("#e8e8e0"),
        shirt=rgb("#d8d0b8"),
        pants=rgb("#4a3f30"),
        shoes=rgb("#2a1c14"),
        hat=rgb("#a08a5a"),
        hat_brim=True,
    ),
    "megan": Look(
        skin=rgb("#d9a27a"),
        hair=rgb("#3a2a20"),
        shirt=rgb("#2a2a30"),
        pants=rgb("#3a3a44"),
        shoes=rgb("#1a1414"),
        vest=rgb("#1a1414"),
    ),
    "drifter": Look(
        skin=rgb("#c98f68"),
        hair=rgb("#6b4a2a"),
        shirt=rgb("#5a6a4a"),
        pants=rgb("#4a4038"),
        shoes=rgb("#2a1c14"),
        hat=rgb("#5a5a52"),
        cap=True,
    ),
    "wanderer": Look(
        skin=rgb("#f0c8a8"),
        hair=rgb("#b87a3a"),
        shirt=rgb("#6a4a7a"),
        pants=rgb("#2a3a4a"),
        shoes=rgb("#3a2a1a"),
    ),
    "raider": Look(
        skin=rgb("#b07a56"),
        hair=rgb("#1a1414"),
        shirt=rgb("#7a1e1e"),
        pants=rgb("#2a2a2a"),
        shoes=rgb("#1a1414"),
        vest=rgb("#3a3030"),
        bare_arms=True,
    ),
    "thug": Look(
        skin=rgb("#d9a27a"),
        hair=rgb("#8a8a8a"),
        shirt=rgb("#1e1e24"),
        pants=rgb("#3a2a20"),
        shoes=rgb("#1a1414"),
        hat=rgb("#7a1e1e"),
        cap=True,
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
