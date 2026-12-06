import {
  Container,
  Mesh,
  MeshGeometry,
  type Rectangle,
  Texture,
  type TextureSource,
} from "pixi.js"
import { PERSPECTIVE_LEAN, PERSPECTIVE_TILT } from "../utils/constants.ts"

/**
 * Faces seen only from one side of the screen: a west face (-1) shows when
 * it stands right of the vanishing line, an east face (1) when left of it.
 */
export type FaceSide = -1 | 0 | 1

type Quad = {
  /**
   * World corners (x, y, height), clockwise from the texture's top left.
   */
  corners: number[]
  uvs: number[]
  tx: number
  ty: number
  side: FaceSide
  state: number
}

const atlases = new WeakMap<TextureSource, Texture>()

function atlasOf(source: TextureSource): Texture {
  let atlas = atlases.get(source)
  if (!atlas) {
    atlas = new Texture({ source })
    atlases.set(source, atlas)
  }
  return atlas
}

class Layer {
  public readonly mesh: Mesh
  private _positions = new Float32Array(0)
  private _uvs = new Float32Array(0)
  private _indices = new Uint32Array(0)
  private _count = 0

  public constructor(texture: Texture) {
    this.mesh = new Mesh({
      geometry: new MeshGeometry({
        positions: new Float32Array(8),
        uvs: new Float32Array(8),
        indices: new Uint32Array(6),
      }),
      texture,
    })
  }

  public begin(capacity: number): void {
    if (this._positions.length < capacity * 8) {
      this._positions = new Float32Array(capacity * 8)
      this._uvs = new Float32Array(capacity * 8)
      this._indices = new Uint32Array(capacity * 6)
    }
    this._count = 0
  }

  public push(screen: number[], uvs: number[]): void {
    const base = this._count * 8
    for (let i = 0; i < 8; i++) {
      this._positions[base + i] = screen[i] ?? 0
      this._uvs[base + i] = uvs[i] ?? 0
    }
    const vertex = this._count * 4
    const index = this._count * 6
    this._indices[index] = vertex
    this._indices[index + 1] = vertex + 1
    this._indices[index + 2] = vertex + 2
    this._indices[index + 3] = vertex
    this._indices[index + 4] = vertex + 2
    this._indices[index + 5] = vertex + 3
    this._count++
  }

  public end(): void {
    const geometry = this.mesh.geometry
    this.mesh.visible = this._count > 0
    if (this._count === 0) return
    geometry.positions = this._positions.subarray(0, this._count * 8)
    geometry.uvs = this._uvs.subarray(0, this._count * 8)
    geometry.indices = this._indices.subarray(0, this._count * 6)
  }
}

const screen: number[] = new Array(8).fill(0)

/**
 * A group of textured faces with world corners at a height (walls, a
 * house), projected through the 2.5D tilt each frame, vertex by vertex:
 * tops follow the perspective, and the flanks facing the middle of the
 * screen show. Faces are hidden on never-seen tiles and dimmed on
 * remembered ones.
 */
export default class Volume extends Container {
  private readonly _quads: Quad[] = []
  private readonly _lit: Layer
  private readonly _dim: Layer
  private _minX = Number.POSITIVE_INFINITY
  private _minY = Number.POSITIVE_INFINITY
  private _maxX = Number.NEGATIVE_INFINITY
  private _maxY = Number.NEGATIVE_INFINITY

  public constructor(source: TextureSource, dimTint: number) {
    super({ label: "volume" })
    const atlas = atlasOf(source)
    this._lit = new Layer(atlas)
    this._dim = new Layer(atlas)
    this._dim.mesh.tint = dimTint
    this.addChild(this._dim.mesh, this._lit.mesh)
  }

  /**
   * Adds a face showing `texture` (or the `v0`-`v1` band of it), its
   * corners clockwise from the texture's top left as (x, y, height).
   */
  public add(
    texture: Texture,
    corners: number[],
    tx: number,
    ty: number,
    side: FaceSide = 0,
    v0 = 0,
    v1 = 1,
  ): void {
    const { frame, source } = texture
    const u0 = frame.x / source.width
    const u1 = (frame.x + frame.width) / source.width
    const top = (frame.y + frame.height * v0) / source.height
    const bottom = (frame.y + frame.height * v1) / source.height
    this._quads.push({
      corners,
      uvs: [u0, top, u1, top, u1, bottom, u0, bottom],
      tx,
      ty,
      side,
      state: 2,
    })
    for (let i = 0; i < 12; i += 3) {
      const x = corners[i] ?? 0
      const y = corners[i + 1] ?? 0
      this._minX = Math.min(this._minX, x)
      this._maxX = Math.max(this._maxX, x)
      this._minY = Math.min(this._minY, y)
      this._maxY = Math.max(this._maxY, y)
    }
  }

  /**
   * Refreshes the fog state (0 unseen, 1 remembered, 2 visible) of faces.
   */
  public fog(state: (tx: number, ty: number) => number): void {
    for (const quad of this._quads) quad.state = state(quad.tx, quad.ty)
  }

  public project(view: Rectangle, margin: number): void {
    if (
      this._maxX < view.x - margin ||
      this._minX > view.x + view.width + margin ||
      this._maxY < view.y - margin ||
      this._minY > view.y + view.height + margin
    ) {
      this.visible = false
      return
    }
    this.visible = true
    const tilt = PERSPECTIVE_TILT
    const middle = view.x + view.width / 2
    this._lit.begin(this._quads.length)
    this._dim.begin(this._quads.length)
    for (const quad of this._quads) {
      if (quad.state === 0) continue
      const c = quad.corners
      if (quad.side !== 0 && ((c[0] ?? 0) - middle) * quad.side >= 0) continue
      for (let i = 0; i < 4; i++) {
        const x = c[i * 3] ?? 0
        const y = c[i * 3 + 1] ?? 0
        const h = c[i * 3 + 2] ?? 0
        const u = (x - view.x) / view.width
        const v = (y - view.y) / view.height
        const k = tilt > 0 ? Math.exp(tilt * v) : 1
        const lift = h * k
        screen[i * 2] =
          (0.5 + (u - 0.5) * k) * view.width * (1 + lift * PERSPECTIVE_LEAN) -
          (view.width / 2) * lift * PERSPECTIVE_LEAN
        screen[i * 2 + 1] = (tilt > 0 ? (k - 1) / tilt : v) * view.height - lift
      }
      ;(quad.state === 2 ? this._lit : this._dim).push(screen, quad.uvs)
    }
    this._lit.end()
    this._dim.end()
  }

  public override destroy(): void {
    this._lit.mesh.geometry.destroy()
    this._dim.mesh.geometry.destroy()
    super.destroy({ children: true })
  }
}
