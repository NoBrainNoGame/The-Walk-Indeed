#!/usr/bin/env python3
"""Stop hook: remind the agent to update docs/game-design.md when src/ changes."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path


def git_changed(repo_root: Path, path: str) -> bool:
    proc = subprocess.run(
        ["git", "-C", str(repo_root), "status", "--porcelain", "--", path],
        capture_output=True,
        text=True,
        check=False,
    )
    return bool(proc.stdout.strip())


def main() -> int:
    raw = sys.stdin.read().strip()
    payload = json.loads(raw) if raw else {}

    is_antigravity = "hookEventName" in payload or "continuationActive" in payload

    if payload.get("continuationActive") or payload.get("stop_hook_active"):
        print("{}")
        return 0

    if payload.get("terminationReason") in {"USER_CANCELED", "ERROR"}:
        print("{}")
        return 0

    repo_root = Path(__file__).resolve().parents[2]
    src_changed = git_changed(repo_root, "src")
    gdd_changed = git_changed(repo_root, "docs/game-design.md")

    if src_changed and not gdd_changed:
        reason = (
            "Des fichiers dans `src/` ont été modifiés sans mise à jour de `docs/game-design.md`. "
            "S'il s'agit d'une feature ou d'un changement de gameplay, d'UI ou de contrôles, "
            "mets à jour `docs/game-design.md`. S'il s'agit uniquement d'un bugfix/refactor sans "
            "impact sur les specs, indique-le brièvement."
        )
        decision = "continue" if is_antigravity else "block"
        print(json.dumps({"decision": decision, "reason": reason}, ensure_ascii=False))
        return 0

    print("{}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
