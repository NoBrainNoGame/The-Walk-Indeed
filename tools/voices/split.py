"""Splits one ElevenLabs take holding all of a voice's lines (in the order of
`lineKeys` in src/data/voices.ts, separated by pauses) into
public/assets/voices/<voice>-<line>.mp3.

Usage: python3 tools/voices/split.py <voice> <take.mp3> [words.json]

With the words.json of an ElevenLabs transcription (word timestamps, lines
separated by "[long pause]"), cuts are exact; otherwise lines are aligned on
silences by the length of their text.
"""

import json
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


def voice_texts(voice):
    source = open(os.path.join(ROOT, "src", "data", "voices.ts")).read()
    block = source.split(f"\n  {voice}: {{", 1)[1].split("\n  },", 1)[0]
    return dict(re.findall(r'(\w+):\s*"((?:[^"\\]|\\.)*)"', block))


def weight(text):
    pauses = len(re.findall(r"[.!?]+|\.\.\.|,", text))
    return len(text) + 4 * pauses + 6


def align(gaps, head, tail, weights):
    """Picks the gaps between lines so that each line lasts about as long as
    its text, favouring long gaps."""
    count = len(weights)
    best = None
    rate = (tail - head - sum(b - a for a, b in gaps) * 0.3) / sum(weights)
    for _ in range(4):
        n = len(gaps)
        cost = [[float("inf")] * (count) for _ in range(n + 1)]
        back = [[-1] * count for _ in range(n + 1)]
        starts = [head] + [b for _, b in gaps]
        ends = [a for a, _ in gaps] + [tail]

        def line_cost(i, start, end):
            expected = weights[i] * rate
            return ((end - start - expected) / (expected * 0.35 + 0.3)) ** 2

        for g in range(n):
            cost[g + 1][0] = line_cost(0, head, ends[g]) - 2 * (gaps[g][1] - gaps[g][0])
        for i in range(1, count - 1):
            for g in range(n):
                for prev in range(g):
                    if cost[prev + 1][i - 1] == float("inf"):
                        continue
                    value = cost[prev + 1][i - 1] + line_cost(i, starts[prev + 1], ends[g]) - 2 * (gaps[g][1] - gaps[g][0])
                    if value < cost[g + 1][i]:
                        cost[g + 1][i] = value
                        back[g + 1][i] = prev + 1
        total, last = float("inf"), -1
        for g in range(n):
            if cost[g + 1][count - 2] == float("inf"):
                continue
            value = cost[g + 1][count - 2] + line_cost(count - 1, starts[g + 1], tail)
            if value < total:
                total, last = value, g + 1
        chosen = []
        node, i = last, count - 2
        while i >= 0:
            chosen.append(node - 1)
            node = back[node][i]
            i -= 1
        chosen.reverse()
        best = [gaps[g] for g in chosen]
        bounds = [head] + [x for gap in best for x in gap] + [tail]
        spoken = sum(bounds[k * 2 + 1] - bounds[k * 2] for k in range(count))
        rate = spoken / sum(weights)
    return best


def word_bounds(path, count):
    words = [w for w in json.load(open(path))["words"] if w.get("type") == "word"]
    lines, current = [], []
    for word in words:
        if word["text"].startswith("[") or word["text"].endswith("]"):
            if current:
                lines.append(current)
            current = []
        else:
            current.append(word)
    if current:
        lines.append(current)
    if len(lines) != count:
        raise SystemExit(f"transcript has {len(lines)} lines, expected {count}")
    return [(line[0]["start"], line[-1]["end"]) for line in lines]


def silences(path):
    log = subprocess.run(
        ["ffmpeg", "-i", path, "-af", "silencedetect=noise=-38dB:d=0.3", "-f", "null", "-"],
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
    texts = voice_texts(voice)
    if len(sys.argv) > 3:
        spans = word_bounds(sys.argv[3], len(keys))
        bounds = [spans[0][0] - PAD]
        for (_, end), (start, _) in zip(spans, spans[1:]):
            middle = (end + start) / 2
            bounds += [min(end + PAD, middle), max(start - PAD, middle)]
        bounds.append(spans[-1][1] + PAD)
        export(voice, path, keys, texts, bounds, total, 0)
        return
    inner = [gap for gap in gaps if gap[0] > 0.05 and gap[1] < total - 0.05]
    if len(inner) < len(keys) - 1:
        raise SystemExit(f"found {len(inner) + 1} segments, expected {len(keys)}")
    head = gaps[0][1] if gaps and gaps[0][0] <= 0.05 else 0
    tail = gaps[-1][0] if gaps and gaps[-1][1] >= total - 0.05 else total
    cuts = align(inner, head, tail, [weight(texts[key]) for key in keys])
    bounds = [head] + [x for gap in cuts for x in gap] + [tail]
    export(voice, path, keys, texts, bounds, total, PAD)


def export(voice, path, keys, texts, bounds, total, pad):
    os.makedirs(TARGET, exist_ok=True)
    for index, key in enumerate(keys):
        start = max(0, bounds[index * 2] - pad)
        end = min(total, bounds[index * 2 + 1] + pad)
        out = os.path.join(TARGET, f"{voice}-{key}.mp3")
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y", "-i", path, "-ac", "1", "-ar", "32000", "-b:a", "56k", "-af",
             f"atrim={start:.3f}:{end:.3f},asetpts=PTS-STARTPTS,loudnorm=I=-18:TP=-2,"
             f"afade=t=in:d=0.01,afade=t=out:st={max(0, end - start - 0.04):.3f}:d=0.04", out],
            check=True,
        )
        print(f"{key}: {end - start:.2f}s  {texts[key]}")


main()
