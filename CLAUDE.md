# The Walk, Indeed

Top-down 2D zombie survival game built with **PixiJS 8**, **TypeScript**, and **Vite**, managed with **Bun**.

## Living Game Design Document (GDD)

- **`docs/game-design.md`** is the living specification of the game (implemented features, stubs, and planned mechanics from [the founding Twitch stream transcript](docs/vod-2321626013-transcript.md)).
- **Every feature or gameplay/UI change must update `docs/game-design.md`** in the same change set (mark `[x]`/`[~]`/`[ ]`, document new mechanics, constants, controls, or entities).
- A `Stop` hook (`.claude/settings.json` for Claude Code and `.agents/hooks.json` for Antigravity) checks whether `src/` changed without `docs/game-design.md` being updated and reminds you before finishing.

## Commands

- **Install**: `bun install`
- **Dev server**: `bun run dev` (Vite)
- **Typecheck + build**: `bun run build` (`tsc && vite build`)
- **Typecheck only**: `bun run typecheck`
- **Tests**: `bun test` (Bun test runner, `*.test.ts` files next to the code)
- **Lint + format check**: `bun run lint` (`biome check .`)
- **Format + safe fixes**: `bun run format` (`biome check --write .`)

Always run `bun run typecheck`, `bun run lint` and `bun test` before considering a task done.

## Code Style & TypeScript Rules

Enforced by `tsconfig.json` and `biome.json` (Biome replaces ESLint and Prettier):

- **No semicolons**, double quotes, trailing commas, 2-space indent, 80 columns.
- **Explicit member accessibility** (`useConsistentMemberAccessibility`): every class field, constructor, parameter property, getter/setter, and method must have `public`, `protected`, or `private`.
- **`override` keyword required** (`noImplicitOverride: true`) when overriding base class members (including the `Entity` lifecycle hooks `onSetup`/`onUpdate`/`onDestroy`).
- **Property method signatures** (`useConsistentMethodSignatures`): `foo: () => void` in types, not `foo(): void`.
- **Strict TypeScript**: `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`.
- **`.ts` import extensions** everywhere; imports are sorted by Biome.
- Private/protected members are prefixed with `_`. Tunable numbers live in `src/utils/constants.ts`.

## Architecture

```
src/
├── main.ts                  # Entry point: creates App, sets it up, switches to "title"
├── core/
│   ├── pixi.ts              # PixiJS Application singleton (CullerPlugin, exposed as __PIXI_APP__)
│   ├── App.ts               # Root Entity: Pixi init, ticker, input polling, scene switching
│   ├── Entity.ts            # Base lifecycle node (EventEmitter, children, setup/update/destroy)
│   ├── Scene.ts             # Base scene: owns a root Container, emits "switchScene"
│   ├── input.ts             # `input` singleton (AZERTY + gamepad, pressed/just pressed, `input.movement`)
│   └── debug.ts             # `debug` singleton, toggled with F3
├── ai/
│   ├── llm.ts               # Local language model client (Web Worker, WebGPU/WASM), only for minor lines
│   ├── llm.worker.ts        # transformers.js text generation in a worker
│   ├── lines.ts             # Prompts, fallback lines and answer cleaning (+ tests)
│   ├── recruit.ts           # Recruitment for Jev: situation summary, prompt, answer parsing, rules fallback (+ tests)
│   └── jev.ts               # Client for Jev, the player's decision AI, through the api/jev.ts server route
├── audio/
│   ├── audio.ts             # WebAudio engine: buses (music, sfx, ambience, voice), spatialisation
│   ├── theme.ts             # Theme notes generated from tools/music/main.flp (do not edit)
│   ├── Music.ts             # Procedural, looping, adaptive soundtrack played from the theme
│   ├── Ambience.ts          # Wind, crickets, crows, distant moans
│   ├── sfx.ts               # Synthesized sound effects + EngineSound
│   └── voice.ts             # Voiced dialogue lines (mp3) with a retro murmur fallback
├── scenes/
│   ├── index.ts             # Scene registry (name -> class), a fresh instance per switch
│   ├── TitleScreen.ts       # Main menu: continue, new game, seed input, music toggle
│   └── Survival.ts          # Gameplay: world stages, camera, spawner, targeting, mouse attacks, pause, game over
├── world/
│   ├── Camera.ts            # World position shown at screen center + visible world rectangle
│   ├── SpatialGrid.ts       # Uniform grid for neighbour queries
│   ├── Terrain.ts           # Seeded infinite terrain: chunk display/unload, solid tiles, raycast
│   ├── generation.ts        # Pure, deterministic chunk generator (biomes, buildings along streets) (+ tests)
│   ├── roads.ts             # Places km apart (towns, rare dead cities, roadside sites) linked by a relative neighbourhood graph; streets, cul-de-sacs, parkings (+ tests)
│   ├── RoadPainter.ts       # Smooth road rendering per chunk (asphalt, dashes along the road, crossings, stalls)
│   ├── noise.ts             # Seeded value noise + fractal noise
│   ├── collision.ts         # Feet-box collisions with sliding, feet-circle separation (+ tests)
│   ├── vision.ts            # Line of sight raycasting on the tile grid (+ tests)
│   ├── FogOfWar.ts          # Fog per chunk, explored memory, fading of unseen characters/furniture
│   ├── Character.ts         # Animated character: health, facing, gait/pose (limbs, crawl, ground), hit flash, movement
│   ├── Effects.ts           # Corpses, blood decals and particles, head explosions, muzzle flash, floating text
│   ├── Survivor.ts          # Survivor: inventory, weapons, orders, search, hunger, care (self/teammates), bites/infection/death, lessons
│   ├── SurvivorBrain.ts     # Auto mode: orders, preferences, target lock & chaining, panic, medic, watch
│   ├── StrangerBrain.ts     # Strangers: wander, defend, raiders hunt the troop and break the camp
│   ├── diplomacy.ts         # Dialogue questions, lie detection, trust, recruit chance, trade offers (+ tests)
│   ├── PathFollower.ts      # Steering toward a goal: straight line or A* path around obstacles
│   ├── plan.ts              # Task list per survivor (attack, move, search, care, build, talk, salvage, vehicle) (+ tests)
│   ├── quests.ts            # Quests from failed actions: requirements, sources, progress per bag (+ tests)
│   ├── PlanMarkers.ts       # Draws every survivor's plan in the world, per-member colors
│   ├── pathfinding.ts       # A* on the tile grid, 8 directions, no corner cutting (+ tests)
│   ├── combat.ts            # Weapon skill, melee hit/damage, shot spread, Hit/gore, zombie gaits (+ tests)
│   ├── Knowledges.ts        # Per-character knowledges and teaching rules (+ tests)
│   ├── Inventory.ts         # Weight-limited item stacks (+ tests)
│   ├── loot.ts              # Container loot tables, deterministic rollLoot (tested in medical.test.ts)
│   ├── medical.ts           # Amputation, hemorrhage, healing and hunger rules (+ tests)
│   ├── infection.ts         # Bite chance/zones and infection timeline (+ tests)
│   ├── difficulty.ts        # Zombie wave size and spawn rate over time (+ tests)
│   ├── Camp.ts              # Camp sites/structures: placement rules, work, damage, watchtower, save
│   ├── salvage.ts           # What taking apart walls, furniture, trees, camp structures gives (+ tests)
│   ├── sharedBag.ts         # Bags pooled by troop members close to each other (+ tests)
│   ├── save.ts              # Save format (seed + world diff + troop), localStorage, start options (+ tests)
│   ├── levels.ts            # Upper floors: level of a position, ground projection, LEVEL_OFFSET
│   ├── perspective.ts       # 2.5D tilt mapping between flat and tilted screen (+ tests)
│   ├── Upright.ts           # Plants standing sprites upright on their projected anchor, fog tint
│   ├── Volume.ts            # 3D faces (walls, houses) reprojected per vertex, flanks facing the middle
│   ├── PerspectiveFilter.ts # GLSL filter tilting the world container
│   ├── Rooftops.ts          # Whole buildings (facade + roof) while nobody sees inside, fog lifting
│   ├── Chatter.ts           # Troop chatter: whispered lines from the local model (or written ones) when calm
│   ├── driving.ts           # Seeded vehicle placement, conditions, crashes, steering (+ tests)
│   ├── Vehicle.ts           # Car/moto/bike/horse entity: driving, crashes, running over, repair, fuel
│   └── Zombie.ts            # Zombie AI (hearing noise, purposeful-horde following, A* chasing through the camp, biting, breaking structures)
├── ui/
│   ├── ActionPrompts.ts     # Overhead HP/status icons, care and hover action bubbles (one option per member)
│   ├── Dialogue.ts          # Stranger dialogue (pauses): questions, recruit, trade, attack
│   ├── Delegation.ts        # Pausing prompt: give a failed action to a member who can do it
│   ├── QuestLog.ts          # Quests on the left edge (star to keep, sources, READY)
│   ├── Button.ts            # Clickable pixel-font text
│   ├── Minimap.ts           # Explored-terrain minimap and large map (M or click)
│   ├── Planner.ts           # Planning side panel (Tab/Start, pauses, world visible): orders, plans, auto preferences
│   ├── palette.ts           # Title-screen palette shared by the HUD, planner and prompts
│   ├── pixelFont.ts         # Pixel bitmap font loading + pixelText() helper
│   └── SurvivalHud.ts       # Title-styled HUD (cards, portraits, icons, bag grid, key caps) and game over
├── data/                    # Static game data & persisted settings
│   ├── actions.ts           # Character actions & soundVolume
│   ├── characteristics.ts   # Numeric character stats (0-100, never evolve)
│   ├── knowledges.ts        # Level-less, teachable knowledges (firstAid, medicine, ...)
│   ├── backgrounds.ts       # Pre-outbreak jobs and the knowledges they give
│   ├── characters.ts        # Survivor presets (sprite, background, characteristics, starting items)
│   ├── items.ts             # Items catalog (weapons, ammo, food, medical, materials)
│   ├── orders.ts            # Order kinds, auto-mode preferences (behaviour, attitude, firearms, flee)
│   ├── sprites.ts           # Spritesheet names (survivors, zombified survivors, civilians)
│   ├── weapons.ts           # Weapons catalog (melee, firearm, throwable)
│   ├── vehicles.ts          # Vehicle catalog (seats, speed, tank, noise, body, knowledge)
│   ├── voices.ts            # Dialogue lines per voice (ElevenLabs takes)
│   ├── strangers.ts         # Parody strangers + seeded stranger generator
│   ├── structures.ts        # Camp structures catalog (cost, health, build time, solid/opaque, knowledge)
│   └── settings.ts          # localStorage-backed settings + settingEmitter
└── utils/
    ├── constants.ts         # Gameplay constants (tile size, radiuses, speeds, counts)
    ├── enums.ts             # Direction, GamepadButton, GamepadAxis, GameAction
    ├── math.ts              # dist, angleBetween, vectorAngle, angleToVector, angleToDirection
    └── random.ts            # randomInRange/IntInRange/Entry + seeded mulberry32, hash2d, randomSeed
```

Assets live in `public/assets/` (`sprites/*.json|png`, `tiles/tiles.json|png`, `fx/gore.json|png`, `ui/icons.json|png`, `fonts/pixel.fnt|png`, `vehicles/vehicles.json|png`, `action-bubble.png`, `voices/<voice>-<line>.mp3`); favicons in `public/`. Character sheets, favicons and the pixel font are **generated**, never hand-edited: change `tools/sprites/generate.py`, `tools/sprites/tiles.py`, `tools/sprites/fx.py`, `tools/sprites/vehicles.py` (voxel models rendered in 16 headings by sprite stacking) or `tools/sprites/font.py` and rerun them with `python3` (Pillow). Spritesheet frame names are prefixed with the sheet name (`zombie-office-walk-up-1`) to avoid `Assets` cache collisions; animations keep generic names (`walk-up`).

Audio is synthesized at runtime (no music file): `python3 tools/music/flp2ts.py` regenerates `src/audio/theme.ts` from the FLP, `python3 tools/voices/split.py <voice> <take.mp3> [words.json]` splits an ElevenLabs take (lines separated by `[long pause]`) into line files, exactly with the take's transcription word timestamps. Play sounds through `sfx`/`music`/`ambience`/`voices`, never `HTMLAudioElement`.

**Art direction: retro arcade pixel art.** Textures use nearest scaling and the renderer has no antialiasing: keep integer scales (the world is then tilted by the 2.5D `PerspectiveFilter`, nearest-sampled), use `pixelText()` (font sizes in multiples of `PIXEL_FONT_SIZE`) instead of `Text`.

## Key Patterns & PixiJS v8 Guardrails

- **Entity lifecycle**: `setup()` awaits `onSetup()`, recursively sets up `children`, then sets `isSetup = true`. `update(ticker)` only runs when `isSetup` is true. Adding a child to an already-setup parent triggers `entity.setup()` asynchronously. `removeChild()` destroys the child; `destroy()` empties `children`.
- **Scenes are instantiated on each switch** (`new scenes[name]()`), so scene state never leaks between runs. A scene asks for a switch with `this.switchScene(name)`.
- **Scene time**: gameplay timers use `Survival.time` (ms, frozen on game over and while `Survival.paused`), never `Date.now()`.
- **Pause**: while the planner is open, `Survival.update` only updates the HUD and the planner: world entities, fog and terrain are frozen.
- **Survivor control**: the selected survivor reads input (or runs its task list as autopilot until the player moves); every other one is driven by its `SurvivorBrain` (moves via `PathFollower`). In troop auto mode (`Survival.troopAuto`) no one is selected and `Survival.leader` replaces the selected survivor for following and the camera.
- **Pointer events**: world clicks go to `Survival._pointerCatcher`, a full-screen static container _under_ the world. Never make the scene or world container `static`: Pixi would then hit-test every child (fog, tiles) and they would swallow clicks meant for sprites.
- **World entities receive their `Survival` scene** in the constructor (`this._world`) and add their display objects to its stages (`characterStage`, `debugStage`, ...). Positions are world coordinates; `Camera` moves the scene container.
- **Frame-rate independence**: scale per-frame movement by `ticker.deltaTime` and timers by `ticker.deltaMS`.
- **Culling** is done by Pixi's `CullerPlugin`: set `cullable: true` on world display objects instead of adding/removing them manually.
- **Personal space**: `Survival._separateCharacters()` pushes standing characters apart each frame (`Character.nudge`, feet circle `CHARACTER_FEET_RADIUS`); never stack characters on purpose.
- **Neighbour queries** go through `SpatialGrid` (rebuilt each frame in `Survival.onUpdate`), never through a full scan of `zombies`. Expensive AI decisions are throttled (`ZOMBIE_DECISION_INTERVAL_MS`).
- **Do not destroy shared `Assets` textures**: never call `.destroy(true)` (or `{ texture: true }`) on objects using textures from `Assets.load()`. Use `.destroy()` or `.destroy({ children: true })`.
- **Avoid per-frame allocations in `onUpdate`**: reuse `Filter` instances, `Point`s, scratch arrays and shared `GraphicsContext`s.
- **Only `Container`s have children** in PixiJS v8: wrap a `Sprite` and its `Text` in a `Container`.
- **PixiJS v8 `TextStyle`**: Use `stroke: { color, width }` instead of the deprecated `strokeThickness`.
- **World generation must stay deterministic**: anything derived from the map uses the seed (`hash2d`, `fractalNoise`, `mulberry32`), never `Math.random()`. Gameplay randomness (zombie spawns, bites) may use `Math.random()`.
- **Terrain queries** (`terrain.isSolidAt`, `isWalkable`, `findWalkable`, `raycast`) work anywhere: chunk data is generated on demand.
- **Catalog typing**: `items` and `weapons` are exported as `Record<Name, Item|Weapon>` so optional fields can be read on any entry; names come from the literal definitions.
- **Headless testing**: the running `Survival` scene is exposed as `globalThis.__SURVIVAL__` (next to `__PIXI_APP__`) for Playwright checks.
- **Line of sight**: world stages are ordered floor, floor effects, characters, `fog.layer`, debug, sky. Anything an enemy or NPC shows in the world must respect `fog.isVisible()` (characters use `seen` / `memoryMs`); the player's survivors are always visible.
- **Character looks**: never rotate or swap sprite textures by hand; use `Character.setGait` (`walk`, `walk-noarm`, `walk-noleg`, `crawl`) and `setPose` (`lying`, `agony`, `dead`, `dead-headless`, `null` to stand). Sheet animations are `<gait>-<direction>` and the pose names.
- **Hits** go through `receiveHit({ damage, from, gore })`; gore kills blow the head up through `Survival.effects`.
- **Orders from the UI** go through `Survival.assignTask(actor, task)` (immediate when the incarnated survivor is in reach, else first in the task list).
- **Failed actions** of the incarnated survivor call `Survival.requestHelp(actor, { key, title, reason, needs, task? })`: it opens the pausing `Delegation` prompt when another member meets the `needs`, otherwise a quest in `QuestLog`. Any new refusal should go through it.
- **Roads** are shapes (`RoadNetwork.shapesIn`), drawn smooth by `RoadPainter`; gameplay reads the tile raster (`roadAt`/`isRoad`). Tiles are `TILE_SIZE` = 48 px.
- **Shared bag**: anything a survivor consumes or checks (costs, food, ammo, medical, blades, fuel, parts) goes through `survivor.bag` (pooled with members within `SHARED_BAG_RADIUS`, cached per frame by `Survival.bagOf`), never `survivor.inventory` directly; loot still goes into `inventory`.
- **Recruitment** chances come from Jev, the player's decision LLM (`Dialogue._judge()` → `/api/jev`, key in Vercel env `JEV_API_URL`/`JEV_API_KEY`); the rules only stand in while it answers or when it is not configured. The local LLM never decides.
- **Local LLM** (`llm` in `src/ai/llm.ts`): only for lines that do not matter (chatter, small talk); always have a written fallback, never block gameplay on it, never use it for choices or outcomes.
- **Follower AI** defaults to the `protocol` attitude (stealth, no fight unless a member is in grave danger, flee groups, melee, shoot only when cornered).
- **UI colors** come from `src/ui/palette.ts` (title screen palette).
- **Noise**: anything audible goes through `Survival.makeNoise(position, volume)` (visible wave + zombies in range `hear()` it). Zombies only follow other zombies that have a target.
- **Camp**: structures live on the tile grid in `Camp`; built solid/opaque ones are reported to `Terrain.structures` (pathfinding, collisions, fog). Zombies path with `withStructures = false` so they hit the camp instead of walking around it.
- **Humans**: `Survival.survivors` is the troop, `strangers` the people met, `humans` both (zombie prey, separation). A `Survivor` has a `faction`; `isValidTargetFor(attacker, target)` decides who may hit whom; hits carry `by` so kills give loot and the `shaken` state.
- **Right-click menu** pins an `ActionPrompts` bubble and freezes the world (`Survival.menuOpen`), like the planner.
- **Windows**: bullets break windows they cross (`terrain.raycast(..., windows)`), hunting zombies smash them (`Terrain.hitWindow`); `Ground.BrokenWindow` is walkable but slow and blocked for those who cannot climb (`Character.canClimb`, `PathFollower.climb`).
- **Saves**: `Survival.save()` writes `src/world/save.ts`'s `GameSave`; the title screen passes `setStartOptions()` (scenes take no constructor args). Anything new that must survive a reload goes in the save.
- **Debug visualizers** (sound and detection radiuses) go to `Survival.debugStage`, shown with F3.
- **Floors**: upper floors live in the same tile grid shifted by `LEVEL_OFFSET_TILES` (`src/world/levels.ts`); stairs tiles teleport characters (`Character._takeStairs`), `PathFollower` routes through stairs across levels. Compare distances between possibly different floors with `groundDist`, and spawn things at `groundX`.
- **Walls** are RPG Maker style autotiles: `Terrain._showWall` builds each wall/window tile from 4 quarter frames (`wq-<kind>-<corner>`) chosen from its neighbours.
- **Vehicles**: `Survival.vehicles`; parked ones are solid through `Terrain.vehicles`. Survivors inside have `vehicle` set: hidden, not standing, not targetable. `F` goes through `Survival.useVehicle` before searching containers.
- **2.5D**: the world container is tilted by `PerspectiveFilter` (`PERSPECTIVE_TILT`). Convert pointer positions with `Survival.screenToWorld` (never `global + camera.view`) and place interactive world UI on screen with `worldToScreen` (`ActionPrompts.panelLayer`); world sprites must not be interactive since hit tests ignore the filter. Only the ground is tilted: `characterStage` (characters, props, walls, vehicles, roofs) sits outside the filter and `Upright.project()` plants each child upright at its projected anchor (world positions in, screen positions out, plus fog tint); things that stand must go there with a bottom anchor, ground things in `world`, air things in `overlay`. Walls and closed houses are `Volume`s (textured meshes with 3D world corners, reprojected per vertex) so their tops follow the perspective and their flanks show.
