# Playtests

Headless scenarios that play the real game (Playwright, Chromium) and print
PASS/FAIL per GDD feature. Build and serve the game first:

```bash
bun run build && bunx vite preview --port 4173
```

Then run each scenario:

```bash
node tools/playtest/camp-and-weapons.cjs
node tools/playtest/core-systems.cjs
```

- `camp-and-weapons.cjs`: solo start, new weapons, camp plans with the
  build order and the stash, gate, garden, workbench recipes, fuel range,
  place loot, save and reload.
- `core-systems.cjs`: bites and infection, amputation, searching, taking a
  tree apart, driving, hunger, raiders, planner, zombies hearing noise.
