import { defaultFilterVert, Filter, GlProgram } from "pixi.js"

const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform float uTilt;

void main(void)
{
    vec2 screen = vTextureCoord * uInputSize.xy / uOutputFrame.zw;
    float scale = 1.0 + uTilt * screen.y;
    vec2 flatUv = vec2(0.5 + (screen.x - 0.5) / scale, log(scale) / uTilt);
    vec2 texel = floor(flatUv * uOutputFrame.zw) + 0.5;
    finalColor = texture(uTexture, texel * uInputSize.zw);
}
`

/**
 * Tilts the world like a camera looking down at an angle (see
 * `perspective.ts` for the same mapping on the CPU). Nearest sampling
 * keeps the pixel art crisp.
 */
export default class PerspectiveFilter extends Filter {
  public constructor(tilt: number) {
    super({
      glProgram: GlProgram.from({
        vertex: defaultFilterVert,
        fragment,
        name: "perspective-filter",
      }),
      resources: {
        perspectiveUniforms: { uTilt: { value: tilt, type: "f32" } },
      },
    })
  }
}
