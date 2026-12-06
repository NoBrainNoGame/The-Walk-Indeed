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
- **Typecheck only**: `bunx tsc --noEmit`
- **Lint**: `bunx eslint .`
- **Format**: `bun run format` (`bunx prettier --write src`)

Always run `bunx tsc --noEmit` and `bunx eslint .` before considering a task done.

## Code Style & TypeScript Rules

Enforced by `tsconfig.json`, `eslint.config.js`, and `package.json` (Prettier):

- **No semicolons** (`"semi": false`).
- **Explicit member accessibility** (`@typescript-eslint/explicit-member-accessibility`): every class field, constructor, parameter property, getter/setter, and method must have `public`, `protected`, or `private`.
- **`override` keyword required** (`noImplicitOverride: true`) when overriding base class members.
- **Method signature style** (`@typescript-eslint/method-signature-style`): use property/arrow function syntax in interfaces and type literals (`foo: () => void`, not `foo(): void`).
- **Strict TypeScript**: `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`.
- **`.ts` import extensions**: `allowImportingTsExtensions: true` is enabled; keep imports consistent within a file.

## Architecture

```
src/
├── main.ts                  # Entry point: registers scenes, runs appEntity.setup(), switches to "title"
├── core/
│   ├── app.ts               # App (root Entity) + PixiJS Application singleton (exposed as __PIXI_APP__)
│   └── input.ts             # InputManager singleton (AZERTY ZQSD + Gamepad polling)
├── entities/
│   ├── Entity.ts            # Base lifecycle node (EventEmitter, parent/children, setup/update/destroy)
│   ├── ContainerEntity.ts   # Entity with a Pixi Container and viewport culling (onEnterViewport/onExitViewport)
│   ├── Character.ts         # AnimatedSprite character with direction, action bubble, soundRadius
│   ├── Player.ts            # Selectable/controllable Character with sound radius visualizer
│   ├── Zombie.ts            # AI Character chasing player/horde noise with detection radius visualizer
│   └── NPC.ts               # Non-player Character subclass
├── components/
│   ├── Button.ts            # Interactive Pixi Text button Entity
│   ├── Sprite.ts            # Viewport-culled Pixi Sprite Entity
│   └── Toggle.ts            # Two-state Sprite toggle Entity
├── scenes/
│   ├── TitleScreen.ts       # Main menu, background music toggle, "Start new game"
│   ├── Survival.ts          # Main gameplay scene (layered stages: floor, floorEffects, character, sky)
│   └── Settings.ts          # (Stub) Settings scene
├── lists/                   # Static game data & persisted settings
│   ├── scenes.ts            # Scene registry ("title", "survival")
│   ├── actions.ts           # Character actions & soundVolume
│   ├── characteristics.ts   # Character stats definitions
│   ├── characters.ts        # Playable/NPC character presets
│   ├── settings.ts          # localStorage-backed settings + settingEmitter
│   ├── weapons.ts           # (Stub) Weapons catalog
│   └── weaponTypes.ts       # (Stub) Weapon categories
└── utils/
    ├── Scene.ts             # Abstract Scene base class + static Scene.getScene(name)
    ├── enums.ts             # Direction, DirectionAngle, GamepadButton, GamepadAxis, GameAction
    ├── math.ts              # dist, angleBetween, angleToDirection, angleToPoint
    └── random.ts            # randomInRange, randomIntInRange, randomEntry
```

Assets live in `public/assets/` (`human.json`/`png`, `zombie.json`/`png`, `action-bubble.png`, `music-on/off.png`, `titlescreen-background.png`, `main.mp3`).

## Key Patterns & PixiJS v8 Guardrails

- **Entity lifecycle**: `setup()` awaits `onSetup()`, recursively sets up `children`, then sets `isSetup = true`. `update(ticker)` only runs when `isSetup` is true. Adding a child to an already-setup parent triggers `entity.setup()` asynchronously.
- **Do not destroy shared `Assets` textures**: Calling `.destroy(true)` on a `Sprite` or `Spritesheet` loaded via `Assets.load()` destroys the cached `TextureSource` for all entities. Destroy display objects with `.destroy()` (without destroying base textures) or unload via `Assets.unload()` only when safe.
- **Avoid per-frame allocations in `onUpdate`**: Reuse `Filter` instances (e.g. `OutlineFilter`) and `Point`/`Graphics` objects rather than instantiating them every tick.
- **PixiJS v8 `TextStyle`**: Use `stroke: { color, width }` instead of the deprecated `strokeThickness`.
- **Vite build target**: `src/main.ts` uses top-level `await`; if targeting older browsers in `vite.config.ts`, set `build.target: "esnext"` or wrap startup in an async `main()` IIFE.
