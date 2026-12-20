# The Walk, Indeed

Top-down 2D zombie survival game: **PixiJS 8**, **TypeScript**, **Vite**, **Bun**.

## Rules

- **`docs/game-design.md`** (GDD, in French) is the living spec: every gameplay/UI change updates it in the same change set (`[x]`/`[~]`/`[ ]`, mechanics, constants, controls). A `Stop` hook reminds you.
- Before finishing: `bun run typecheck`, `bun run lint` (`bun run format` fixes), `bun test` (`*.test.ts` next to the code). `bun run build` = tsc + vite.
- Style (Biome + strict tsc): no semicolons, double quotes, trailing commas, 2 spaces, 80 columns, `.ts` import extensions, explicit `public`/`protected`/`private` on every member, `override` on overrides (incl. `onSetup`/`onUpdate`/`onDestroy`), `foo: () => void` in types, private members prefixed `_`. Tunable numbers go in `src/utils/constants.ts`.
- **Retro arcade pixel art**: nearest scaling, no antialiasing, integer scales, `pixelText()` (sizes in multiples of `PIXEL_FONT_SIZE`), colors from `src/ui/palette.ts`.
- Generated assets are never hand-edited: rerun `tools/sprites/{generate,tiles,fx,vehicles,font}.py` (python3 + Pillow; `vehicles.py` renders voxel models in 16 headings). Sheet frame names are prefixed with the sheet name. `tools/music/flp2ts.py` regenerates `src/audio/theme.ts`; `tools/voices/split.py <voice> <take.mp3> [words.json]` splits ElevenLabs takes. Play sounds through `sfx`/`music`/`ambience`/`voices`, never `HTMLAudioElement`.

## Layout

- `src/core`: `App`, `Entity` lifecycle, `Scene`, `input` (AZERTY + gamepad), `debug` (F3), `pixi` singleton.
- `src/scenes`: `TitleScreen`, `Survival` (the game: stages, camera, spawns, pause, menus, saves).
- `src/world`: entities (`Survivor`, `Zombie`, `Vehicle`, `Camp`...), brains (`SurvivorBrain`, `StrangerBrain`), pure tested rules (`combat`, `medical`, `infection`, `diplomacy`, `plan`, `quests`, `sharedBag`, `salvage`, `driving`, `save`...), world generation (`generation`, `roads`, `noise`), rendering (`Terrain`, `RoadPainter`, `FogOfWar`, `Upright`, `Volume`, `Rooftops`, `PerspectiveFilter`).
- `src/ui`: HUD, planner, prompts, dialogue, delegation, quest log, minimap.
- `src/ai`: local LLM (`llm`, worker), lines, recruitment for Jev. `api/jev.ts`: Vercel server route.
- `src/data`: static catalogs (items, weapons, vehicles, structures, characters, strangers, voices, orders) and `settings`.

## Key patterns

- **Entities**: `setup()` awaits `onSetup()` then children; `update` only once set up; `removeChild()` destroys. World entities get their `Survival` (`this._world`) and add display objects to its stages. Scenes are new instances per switch (`switchScene`), started with `setStartOptions()`.
- **Time & pause**: gameplay timers use `Survival.time`, never `Date.now()`; scale movement by `ticker.deltaTime`, timers by `ticker.deltaMS`. Planner, dialogue, delegation and right-click menu freeze the world (only HUD/UI update).
- **Performance**: `cullable: true` instead of manual culling; neighbour queries through `SpatialGrid`, never a scan of `zombies`; throttle AI decisions; no per-frame allocations in `onUpdate`; only `Container`s have children.
- **Textures**: never `.destroy(true)` on `Assets` textures (own `RenderTexture`s may be destroyed).
- **Determinism**: anything derived from the map uses the seed (`hash2d`, `fractalNoise`, `mulberry32`); gameplay randomness may use `Math.random()`.
- **Pointer & 2.5D**: world clicks go to `Survival._pointerCatcher` (never make the scene/world `static`). The ground is tilted by `PerspectiveFilter`; convert with `screenToWorld`/`worldToScreen`. Standing things go in `characterStage` with a bottom anchor (`Upright.project()` places them); walls and houses are `Volume`s. World sprites are not interactive.
- **Control**: the selected survivor reads input (or runs its plan); others follow `SurvivorBrain` (default attitude `protocol`: stealth, no fight unless a member is in grave danger, flee groups, melee, shoot only when cornered). Troop auto mode uses `Survival.leader`.
- **Orders** go through `Survival.assignTask(actor, task)`. **Failed actions** of the selected survivor go through `Survival.requestHelp(...)` (pausing delegation prompt, else a quest).
- **Shared bag**: consume/check items through `survivor.bag` (members within `SHARED_BAG_RADIUS`), never `inventory` directly; loot goes into `inventory`.
- **Characters**: looks only via `setGait`/`setPose`; hits via `receiveHit({ damage, from, gore })`; standing characters are pushed apart (`_separateCharacters`). Factions and `isValidTargetFor` decide who hits whom.
- **Noise** via `Survival.makeNoise(position, volume)`. **Line of sight**: anything enemy/NPC shown respects `fog.isVisible()`.
- **Terrain**: `TILE_SIZE` = 48 px; queries (`isSolidAt`, `isWalkable`, `raycast`...) work anywhere. Upper floors share the grid shifted by `LEVEL_OFFSET_TILES` (`groundDist`, `groundX`). Walls are 4-quarter autotiles. Camp structures report to `Terrain.structures` (zombies path without them).
- **Roads** are shapes (`RoadNetwork.shapesIn`) drawn by `RoadPainter`; gameplay reads the raster (`roadAt`/`isRoad`).
- **Vehicles**: `Survival.vehicles`, parked ones are solid; occupants have `vehicle` set (hidden, untargetable); `F` tries `useVehicle` first.
- **AI**: the local LLM only writes minor lines (chatter, small talk) with written fallbacks, never decisions. Recruitment chances come from Jev (`/api/jev`, Vercel env `JEV_API_URL`/`JEV_API_KEY`), rules meanwhile.
- **Saves**: anything that must survive a reload goes in `GameSave` (`src/world/save.ts`).
- **Headless checks**: `globalThis.__SURVIVAL__`, `__PIXI_APP__`, `__LLM__` for Playwright; GDD playtests in `tools/playtest/` (see its README) after gameplay changes.
