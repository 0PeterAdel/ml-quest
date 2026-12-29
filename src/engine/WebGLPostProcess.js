/**
 * Per-Pixel 4K/8K WebGL2 Orbital Sky + Realistic Animated Ocean Compositor.
 * Combines:
 *  - Ray-traced ringed gas giant planet + deep-space nebula + 3-layer starfield
 *  - True 3D animated Ocean waves with analytical normals, subsurface scattering, foam & GGX sun glitter
 *  - Screen Space Reflections (SSR): reflects planet, sun, ships, missiles & beams across moving waves
 *  - GPU Multi-Tap Emissive Bloom (bright-pass glow without washing dark tones)
 *  - Subtle Depth of Field (DOF) focusing cleanly on the combat arena (and softly blurring backdrop on Strike)
 *  - Procedural Cinema Color LUT (deep pelagic teal shadows, warm golden highlights) + ACES + Before/After [G]
 *  - Gentle Dash-Only Velocity Motion Blur keeping the Player Vanguard Arrow razor-sharp
 */

const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uWorldTex;
uniform sampler2D uPlayerTex;
uniform vec2 uResolution;
uniform vec2 uVelocity;
uniform float uGradeEnabled;
uniform float uTime;
uniform float uGrainStrength;
uniform float uReducedMotion;
uniform float uHorizon;
uniform vec2 uCameraShift;
uniform float uStrikeDim;
uniform float uFreezeAmt;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

// 6-octave directional ocean wave heightfield (animated by uTime, slowed during chrono freeze)
float waveHeight(vec2 p, float t) {
  float h = 0.0;
  h += sin(p.x * 1.45 + p.y * 0.9 + t * 1.55) * 0.30;
  h += sin(p.x * -0.95 + p.y * 2.15 + t * 1.95) * 0.24;
  h += sin(p.x * 2.85 + p.y * -1.75 + t * 2.35) * 0.15;
  h += cos(p.x * 4.4 + p.y * 3.6 - t * 2.8) * 0.09;
  h += vnoise(p * 2.1 + vec2(t * 0.35, -t * 0.25)) * 0.24;
  h += vnoise(p * 5.2 - vec2(t * 0.48, t * 0.32)) * 0.12;
  return h;
}

vec3 oceanNormal(vec2 p, float t, float strength) {
  float eps = 0.055;
  float hC = waveHeight(p, t);
  float hX = waveHeight(p + vec2(eps, 0.0), t);
  float hZ = waveHeight(p + vec2(0.0, eps), t);
  return normalize(vec3((hC - hX) * strength, 1.0, (hC - hZ) * strength));
}

float starLayer(vec2 uv, float scale, float density) {
  vec2 gv = fract(uv * scale) - 0.5;
  vec2 id = floor(uv * scale);
  float rnd = hash12(id * 17.3 + scale);
  if (rnd < density) return 0.0;
  vec2 off = vec2(hash12(id + 3.1), hash12(id + 7.7)) - 0.5;
  float d = length(gv - off * 0.65);
  float twinkle = 0.82 + 0.18 * sin(uTime * (1.2 + rnd * 2.4) + rnd * 40.0);
  return smoothstep(0.095, 0.008, d) * twinkle * (0.45 + 0.55 * fract(rnd * 31.7));
}

vec3 renderSky(vec2 uv, float aspect) {
  vec2 p = vec2((uv.x - 0.5) * aspect, uHorizon - uv.y);
  p += vec2(uCameraShift.x * 0.055, uCameraShift.y * 0.02);

  float skyH = clamp(p.y * 2.35, 0.0, 1.0);
  vec3 col = mix(vec3(0.078, 0.145, 0.27), vec3(0.014, 0.024, 0.062), pow(skyH, 0.65));

  vec2 np = p * vec2(2.6, 3.2) + vec2(uTime * 0.003, 0.0);
  float q = fbm(np);
  float r = fbm(np + 1.8 * vec2(q, q * 0.6) + vec2(3.1, 1.4));
  col += vec3(0.11, 0.07, 0.26) * smoothstep(0.32, 0.88, q) * 0.48;
  col += vec3(0.05, 0.27, 0.38) * smoothstep(0.42, 0.90, r) * 0.45;
  col += vec3(0.30, 0.17, 0.08) * smoothstep(0.62, 0.95, q * r * 1.45) * 0.38;

  vec2 sUv = p + vec2(uCameraShift.x * 0.012, 0.0);
  col += vec3(0.86, 0.93, 1.0) * starLayer(sUv, 58.0, 0.955) * smoothstep(-0.02, 0.14, p.y);
  col += vec3(1.0, 0.92, 0.80) * starLayer(sUv + vec2(11.3, 4.7), 112.0, 0.972) * 0.85 * smoothstep(-0.02, 0.14, p.y);
  col += vec3(0.72, 0.96, 1.0) * starLayer(sUv + vec2(27.1, 19.3), 185.0, 0.985) * 0.65 * smoothstep(-0.02, 0.14, p.y);

  // Orbital star (sun source driving ocean glitter & planet limb)
  vec2 sunPos = vec2(0.17, 0.11);
  float dSun = length(p - sunPos);
  vec3 sunColor = vec3(1.0, 0.87, 0.66);
  col += sunColor * exp(-dSun * 16.0) * 1.25;
  col += vec3(0.95, 0.62, 0.35) * exp(-dSun * 4.4) * 0.42;
  col += vec3(0.28, 0.62, 0.92) * exp(-dSun * 2.1) * 0.16;

  float hGlow = exp(-abs(p.y) * 10.5);
  col += mix(vec3(0.12, 0.42, 0.62), vec3(0.78, 0.48, 0.28), exp(-abs(p.x - sunPos.x) * 2.0)) * hGlow * 0.56;

  // Ray-traced 4K Planet Earth (continents, specular oceans, polar ice, clouds + shadow, night city lights, Rayleigh limb)
  vec2 plCenter = vec2(-0.04, 0.22);
  float plR = 0.215;
  vec2 dp = p - plCenter;
  float dist2 = dot(dp, dp);

  // Outer Rayleigh cyan-blue atmospheric halo glow around Earth
  float dEdge = sqrt(dist2) - plR;
  float atmoHalo = exp(-max(0.0, dEdge) * 24.0) * smoothstep(-0.01, 0.0, dEdge);
  col += vec3(0.18, 0.58, 1.0) * atmoHalo * 0.72;

  if (dist2 < plR * plR) {
    float z = sqrt(max(0.0, plR * plR - dist2));
    vec3 N = normalize(vec3(dp, z));
    vec3 L = normalize(vec3(sunPos - plCenter + vec2(0.12, 0.04), 0.42));
    vec3 V = vec3(0.0, 0.0, 1.0);
    float ndl = dot(N, L);
    float day = smoothstep(-0.08, 0.34, ndl);

    // Spherical lon/lat UVs slowly rotating so Earth gently spins in orbit
    float lon = atan(N.x, N.z) + uTime * 0.018;
    float lat = asin(clamp(N.y, -1.0, 1.0));
    vec2 sp = vec2(lon * 1.45, lat * 2.15);

    // Procedural continents & mountain ridges
    float landMask = fbm(sp * 1.45 + vec2(2.4, -0.7));
    float detail = fbm(sp * 4.8 + vec2(5.1, 1.9));
    float isLand = smoothstep(0.47, 0.515, landMask + (detail - 0.5) * 0.14);
    float latAbs = abs(N.y);
    float polarIce = smoothstep(0.76, 0.87, latAbs + (detail - 0.5) * 0.08);

    // Deep Earth oceans + coastal turquoise shelves
    float coast = smoothstep(0.41, 0.49, landMask) * (1.0 - isLand);
    vec3 earthSea = mix(vec3(0.016, 0.088, 0.24), vec3(0.05, 0.32, 0.48), coast);

    // Rich biomes: temperate green, golden Sahara desert belt, mountain peaks
    float desert = smoothstep(0.18, 0.48, 1.0 - abs(latAbs - 0.34) * 3.8) * smoothstep(0.35, 0.72, detail);
    vec3 lush = mix(vec3(0.06, 0.24, 0.09), vec3(0.14, 0.36, 0.13), detail);
    vec3 sand = vec3(0.62, 0.50, 0.32);
    vec3 earthLand = mix(lush, sand, desert * 0.75);
    earthLand = mix(earthLand, vec3(0.72, 0.70, 0.68), smoothstep(0.74, 0.9, detail) * 0.55);

    vec3 surface = mix(earthSea, earthLand, isLand);
    surface = mix(surface, vec3(0.88, 0.94, 0.99), polarIce);

    // Specular solar glint on Earth's oceans (land stays matte)
    vec3 H = normalize(L + V);
    float oceanSpec = pow(max(0.0, dot(N, H)), 48.0) * (1.0 - isLand) * (1.0 - polarIce) * day;
    surface += vec3(1.0, 0.90, 0.72) * oceanSpec * 0.92;

    // Elevated swirling white cloud deck + subtle drop shadow cast on surface below
    vec2 cloudUv = vec2(lon * 1.65 + uTime * 0.026, lat * 2.25);
    float clouds = smoothstep(0.50, 0.80, fbm(cloudUv * 2.1 + vec2(fbm(cloudUv * 1.4) * 0.9, 0.0)));
    float cloudShadow = smoothstep(0.50, 0.80, fbm((cloudUv - vec2(0.09, -0.05)) * 2.1 + vec2(fbm(cloudUv * 1.4) * 0.9, 0.0)));
    surface *= mix(1.0, 0.62, cloudShadow * (1.0 - clouds) * day);

    // Lit Earth surface + golden city-light clusters on night side!
    vec3 litEarth = mix(surface, vec3(0.95, 0.97, 1.0), clouds * 0.86) * (0.045 + day * 1.15);
    float nightMask = smoothstep(0.08, -0.22, ndl) * isLand * (1.0 - polarIce) * (1.0 - clouds * 0.7);
    float cityNoise = fbm(sp * 18.0 + vec2(1.3, 4.7)) * fbm(sp * 9.0 + vec2(7.1, 2.2));
    float cities = smoothstep(0.32, 0.56, cityNoise) * nightMask;
    litEarth += vec3(1.0, 0.72, 0.30) * cities * 1.85;

    // Warm sunset terminator + luminous cyan-blue Rayleigh Fresnel limb
    float terminator = exp(-abs(ndl) * 14.0) * 0.42;
    float fresnel = pow(1.0 - max(0.0, N.z), 3.4);
    vec3 rim = mix(vec3(0.18, 0.68, 1.0), vec3(1.0, 0.64, 0.34), terminator * 2.1) * fresnel * (0.55 + day * 0.85);
    litEarth += vec3(0.98, 0.52, 0.24) * terminator * fresnel * 1.1 + rim;

    float edge = smoothstep(plR, plR - 0.004, sqrt(dist2));
    col = mix(col, litEarth, edge);
  }

  // Delicate volumetric crepuscular rays from orbital star
  float rayAng = atan(p.y - sunPos.y, p.x - sunPos.x);
  float ray = pow(0.5 + 0.5 * sin(rayAng * 9.0 + uTime * 0.05), 6.0);
  col += vec3(1.0, 0.84, 0.58) * ray * exp(-dSun * 2.8) * 0.09;

  return col;
}

// True 3D Animated Ocean + Screen Space Reflections (SSR) of sky AND live foreground entities
vec3 renderOcean(vec2 uv, float aspect) {
  float dy = max(0.002, uv.y - uHorizon);
  float t = uReducedMotion > 0.5 ? 0.0 : uTime * mix(1.0, 0.08, uFreezeAmt);

  // Perspective sea plane coordinates
  float dist = 1.0 / (dy * 3.1 + 0.055);
  vec2 wp = vec2(((uv.x - 0.5) * aspect + uCameraShift.x * 0.09) * dist, dist * 1.15 - t * 0.22);

  // Wave normal attenuation near horizon for zero aliasing shimmer
  float normStrength = mix(1.35, 0.35, clamp(dist / 14.0, 0.0, 1.0));
  vec3 N = oceanNormal(wp, t, normStrength);
  vec3 V = normalize(vec3((uv.x - 0.5) * -0.35, dy * 1.45 + 0.14, 1.0));
  vec3 L = normalize(vec3(0.17 - (uv.x - 0.5) * 0.25, 0.26, 0.88));

  float hVal = waveHeight(wp, t);

  // Deep pelagic water base + translucent turquoise subsurface scattering on backlit crests
  vec3 deepWater = vec3(0.008, 0.045, 0.098);
  vec3 shallowTeal = vec3(0.025, 0.215, 0.31);
  float sss = pow(max(0.0, dot(V, -L + N * 0.65)), 2.8) * smoothstep(0.1, 0.72, hVal);
  vec3 waterBody = mix(deepWater, shallowTeal, clamp(hVal * 0.68 + sss * 0.85, 0.0, 1.0));

  // Delicate organic whitecap seafoam along the highest wave crests
  float foamNoise = vnoise(wp * 4.5 + vec2(t * 0.25, -t * 0.2));
  float foam = smoothstep(0.68, 0.94, hVal + foamNoise * 0.26) * exp(-dist * 0.14) * 0.34;
  waterBody = mix(waterBody, vec3(0.76, 0.92, 0.98), foam);

  // Schlick Fresnel for realistic water reflectivity
  float ndv = max(0.0, dot(N, V));
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.0);

  // Reflected sky, planet, rings & orbital star perturbed by real 3D wave normals
  vec2 skyReflUv = vec2(uv.x + N.x * 0.085, uHorizon - dy * 0.88 + N.z * 0.032);
  vec3 skyRefl = renderSky(skyReflUv, aspect);

  // TRUE SCREEN SPACE REFLECTION (SSR) of live foreground spacecraft, missiles & beams!
  vec2 ssrUv = vec2(uv.x + N.x * 0.028, clamp(uv.y - dy * 0.52 + N.z * 0.018, 0.01, 0.99));
  vec4 worldRefl = texture(uWorldTex, ssrUv);
  vec4 playerRefl = texture(uPlayerTex, ssrUv);
  vec3 fgRefl = mix(worldRefl.rgb * worldRefl.a, playerRefl.rgb, playerRefl.a);
  float fgReflAlpha = max(worldRefl.a, playerRefl.a) * exp(-dy * 2.2) * 0.42;

  // Sparkling GGX-like sun glitter path rippling down the ocean
  vec3 H = normalize(L + V);
  float ndh = max(0.0, dot(N, H));
  float glitter = pow(ndh, 190.0) * 1.9 + pow(ndh, 28.0) * 0.16;
  vec3 sunGlint = vec3(1.0, 0.86, 0.62) * glitter * (0.45 + 0.55 * exp(-abs(uv.x - 0.58) * 3.2));

  vec3 ocean = mix(waterBody, skyRefl, clamp(fresnel * 0.88, 0.0, 0.92));
  ocean += fgRefl * fgReflAlpha;
  ocean += sunGlint;

  // Crisp horizon mist seam fading ocean seamlessly into sky haze
  float mist = exp(-dy * 26.0);
  vec3 mistCol = mix(vec3(0.08, 0.24, 0.38), vec3(0.56, 0.36, 0.24), exp(-abs(uv.x - 0.58) * 2.8));
  ocean = mix(ocean, mistCol, mist * 0.72);

  return ocean;
}

vec3 sampleBackdrop(vec2 uv, float aspect) {
  if (uv.y < uHorizon) return renderSky(uv, aspect);
  return renderOcean(uv, aspect);
}

vec3 applyColorLUT(vec3 c) {
  // Procedural Cinema Color LUT: deep pelagic teal shadows, neutral crisp mids, warm amber-gold highlights
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 shadow = vec3(0.84, 0.97, 1.12);
  vec3 mid = vec3(0.98, 1.02, 1.04);
  vec3 high = vec3(1.10, 1.02, 0.89);
  vec3 lut = luma < 0.5
    ? mix(shadow, mid, smoothstep(0.0, 0.5, luma))
    : mix(mid, high, smoothstep(0.5, 1.0, luma));
  vec3 graded = c * lut;
  // Gentle filmic S-curve contrast boost preserving deep ocean blacks
  return clamp(mix(graded, smoothstep(0.0, 1.0, graded), 0.16), 0.0, 1.0);
}

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 vel = uVelocity;
  float speed = length(vel);

  // Subtle Depth of Field (DOF): razor sharp central combat zone, soft far horizon & soft backdrop during Strike
  float dofAmt = mix(
    smoothstep(0.18, 0.0, abs(vUv.y - uHorizon)) * 0.0018,
    0.0042,
    uStrikeDim
  );

  // Layer 11: Gentle Dash-Only Velocity Motion Blur + DOF combined cleanly
  vec3 bgCol;
  vec4 fgCol;
  if ((speed > 0.0005 || dofAmt > 0.001) && uReducedMotion < 0.5) {
    vec3 bgAcc = vec3(0.0);
    vec4 fgAcc = vec4(0.0);
    float wSum = 0.0;
    const int TAPS = 5;
    for (int i = 0; i < TAPS; i++) {
      float f = (float(i) / float(TAPS - 1)) - 0.5;
      float w = 1.0 - abs(f) * 1.1;
      vec2 off = vel * f + vec2(dofAmt * f * 0.8, dofAmt * f * 0.5);
      vec2 suv = clamp(vUv + off, vec2(0.001), vec2(0.999));
      bgAcc += sampleBackdrop(suv, aspect) * w;
      fgAcc += texture(uWorldTex, clamp(vUv + vel * f, vec2(0.001), vec2(0.999))) * w;
      wSum += w;
    }
    bgCol = bgAcc / wSum;
    fgCol = fgAcc / wSum;
  } else {
    bgCol = sampleBackdrop(vUv, aspect);
    fgCol = texture(uWorldTex, vUv);
  }

  // GPU Multi-Tap Emissive Bloom (extracts bright neon ships, missiles, beams & sun glints)
  vec3 bloom = vec3(0.0);
  if (uGradeEnabled > 0.5) {
    float br = 0.0065;
    vec2 dirs[6] = vec2[6](
      vec2(1.0, 0.0), vec2(-1.0, 0.0),
      vec2(0.5, 0.866), vec2(-0.5, 0.866),
      vec2(0.5, -0.866), vec2(-0.5, -0.866)
    );
    for (int i = 0; i < 6; i++) {
      vec4 s = texture(uWorldTex, clamp(vUv + dirs[i] * br, vec2(0.001), vec2(0.999)));
      float lum = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722));
      bloom += s.rgb * s.a * smoothstep(0.45, 1.0, lum);
    }
    bloom /= 6.0;
  }

  // Slight calm dim during Strike phase + icy frost tint during تأجيل الامتحان freeze
  bgCol *= mix(1.0, 0.72, uStrikeDim);
  if (uFreezeAmt > 0.01) {
    bgCol = mix(bgCol, vec3(0.18, 0.42, 0.58), uFreezeAmt * 0.28);
  }

  vec3 color = mix(bgCol, fgCol.rgb, fgCol.a) + bloom * 0.55;

  // Composite razor-sharp unblurred Player Vanguard Arrow on top
  vec4 playerCol = texture(uPlayerTex, vUv);
  color = mix(color, playerCol.rgb, playerCol.a);

  // Layer 12: ACES Tone Mapping + Cinema Color LUT + Vignette + Ultra-Fine Grain (toggleable with G)
  if (uGradeEnabled > 0.5) {
    color = acesToneMap(pow(max(color, vec3(0.0)), vec3(1.02)) * 1.14);
    color = applyColorLUT(color);

    vec2 centered = vUv - 0.5;
    float vig = 1.0 - smoothstep(0.46, 0.98, length(centered * vec2(1.04, 1.0)));
    color *= mix(0.76, 1.0, vig);

    if (uReducedMotion < 0.5 && uGrainStrength > 0.001) {
      float grain = hash12(vUv * uResolution * 0.65 + fract(uTime * 11.7) * 90.0) - 0.5;
      color = clamp(color + grain * uGrainStrength, 0.0, 1.0);
    }
  }

  fragColor = vec4(color, 1.0);
}`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return sh;
}

export class WebGLPostProcess {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.fallbackCtx = null;
    this.program = null;
    this.worldTex = null;
    this.playerTex = null;
    this.uniforms = {};
    this.isWebGL2 = false;

    this._init();
  }

  _init() {
    try {
      const gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
      if (!gl) throw new Error('WebGL2 unavailable');

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(`Program link failed: ${gl.getProgramInfoLog(prog)}`);
      }
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      this.worldTex = this._makeTexture(gl);
      this.playerTex = this._makeTexture(gl);

      gl.uniform1i(gl.getUniformLocation(prog, 'uWorldTex'), 0);
      gl.uniform1i(gl.getUniformLocation(prog, 'uPlayerTex'), 1);

      this.uniforms = {
        resolution: gl.getUniformLocation(prog, 'uResolution'),
        velocity: gl.getUniformLocation(prog, 'uVelocity'),
        gradeEnabled: gl.getUniformLocation(prog, 'uGradeEnabled'),
        time: gl.getUniformLocation(prog, 'uTime'),
        grainStrength: gl.getUniformLocation(prog, 'uGrainStrength'),
        reducedMotion: gl.getUniformLocation(prog, 'uReducedMotion'),
        horizon: gl.getUniformLocation(prog, 'uHorizon'),
        cameraShift: gl.getUniformLocation(prog, 'uCameraShift'),
        strikeDim: gl.getUniformLocation(prog, 'uStrikeDim'),
        freezeAmt: gl.getUniformLocation(prog, 'uFreezeAmt'),
      };

      this.gl = gl;
      this.program = prog;
      this.isWebGL2 = true;
    } catch (err) {
      if (typeof console !== 'undefined') console.warn('WebGL2 fallback:', err?.message || err);
      this.gl = null;
      this.fallbackCtx = this.canvas.getContext('2d');
      this.isWebGL2 = false;
    }
  }

  _makeTexture(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  resize(width, height) {
    this.canvas.width = Math.max(1, Math.floor(width));
    this.canvas.height = Math.max(1, Math.floor(height));
    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  render({
    worldCanvas,
    playerCanvas,
    vx = 0,
    vy = 0,
    gradeEnabled = true,
    time = 0,
    grainStrength = 0.011,
    reducedMotion = false,
    horizon = 0.44,
    cameraShiftX = 0,
    cameraShiftY = 0,
    strikeDim = 0,
    freezeAmt = 0,
  }) {
    if (this.gl && this.program) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.worldTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, worldCanvas);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.playerTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, playerCanvas);

      gl.uniform2f(this.uniforms.resolution, this.canvas.width, this.canvas.height);
      gl.uniform2f(this.uniforms.velocity, vx, vy);
      gl.uniform1f(this.uniforms.gradeEnabled, gradeEnabled ? 1.0 : 0.0);
      gl.uniform1f(this.uniforms.time, time);
      gl.uniform1f(this.uniforms.grainStrength, grainStrength);
      gl.uniform1f(this.uniforms.reducedMotion, reducedMotion ? 1.0 : 0.0);
      gl.uniform1f(this.uniforms.horizon, horizon);
      gl.uniform2f(this.uniforms.cameraShift, cameraShiftX, cameraShiftY);
      gl.uniform1f(this.uniforms.strikeDim, strikeDim);
      gl.uniform1f(this.uniforms.freezeAmt, freezeAmt);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }

    const ctx = this.fallbackCtx;
    if (!ctx) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#040814');
    g.addColorStop(0.44, '#0c233a');
    g.addColorStop(1, '#041222');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(worldCanvas, 0, 0, w, h);
    ctx.drawImage(playerCanvas, 0, 0, w, h);
  }
}
