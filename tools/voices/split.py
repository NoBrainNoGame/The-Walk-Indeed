"""Splits one ElevenLabs take holding all of a voice's lines (in the order of
`lineKeys` in src/data/voices.ts, separated by long pauses) into
public/assets/voices/<voice>-<line>.mp3.

Usage: python3 tools/voices/split.py <voice> <take.mp3>
"""

import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TARGET = os.path.join(ROOT, "public", "assets", "voices")
PAD = 0.08


def line_keys():
    source = open(os.path.join(ROOT, "src", "data", "voices.ts")).read()
    block = source.split("export const lineKeys = [", 1)[1].split("]", 1)[0]
    return re.findall(r'"(\w+)"', block)


def silences(path):
    log = subprocess.run(
        ["ffmpeg", "-i", path, "-af", "silencedetect=noise=-38dB:d=0.35", "-f", "null", "-"],
        capture_output=True,
        text=True,
    ).stderr
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    duration = re.search(r"Duration: (\d+):(\d+):([\d.]+)", log)
    total = int(duration[1]) * 3600 + int(duration[2]) * 60 + float(duration[3])
    return list(zip(starts, ends)), total


def main():
    voice, path = sys.argv[1], sys.argv[2]
    keys = line_keys()
    gaps, total = silences(path)
    inner = [gap for gap in gaps if gap[0] > 0.05 and gap[1] < total - 0.05]
    cuts = sorted(sorted(inner, key=lambda gap: gap[1] - gap[0])[-(len(keys) - 1) :])
    if len(cuts) != len(keys) - 1:
        raise SystemExit(f"found {len(cuts) + 1} lines, expected {len(keys)}")
    head = gaps[0][1] if gaps and gaps[0][0] <= 0.05 else 0
    tail = gaps[-1][0] if gaps and gaps[-1][1] >= total - 0.05 else total
    bounds = [head] + [x for gap in cuts for x in gap] + [tail]
    os.makedirs(TARGET, exist_ok=True)
    for index, key in enumerate(keys):
        start = max(0, bounds[index * 2] - PAD)
        end = min(total, bounds[index * 2 + 1] + PAD)
        out = os.path.join(TARGET, f"{voice}-{key}.mp3")
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y", "-i", path, "-ss", f"{start:.3f}", "-to", f"{end:.3f}",
             "-ac", "1", "-ar", "32000", "-b:a", "56k", "-af", "loudnorm=I=-18:TP=-2", out],
            check=True,
        )
        print(f"{key}: {end - start:.2f}s")


main()
