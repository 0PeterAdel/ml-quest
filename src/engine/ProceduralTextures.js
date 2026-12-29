/**
 * Layer 1 (Procedural Noise), Layer 4 (PBR Material Shading), and Layer 5 (HDRI Sky + IBL Env Map).
 * Pure code generation — zero external textures or images.
 */

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function hash2D(ix, iy, seed = 1337) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

/** Deterministic 2D value noise returning [0, 1]. */
export function valueNoise2D(x, y, seed = 1337) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const v00 = hash2D(ix, iy, seed);
  const v10 = hash2D(ix + 1, iy, seed);
  const v01 = hash2D(ix, iy + 1, seed);
  const v11 = hash2D(ix + 1, iy + 1, seed);
  return mix(mix(v00, v10, fx), mix(v01, v11, fx), fy);
}

/** Multi-octave Fractal Brownian Motion returning [0, 1]. */
export function fbm2D(x, y, octaves = 4, seed = 1337) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return norm > 0 ? clamp01(sum / norm) : 0;
}

/** Ridged multifractal noise returning [0, 1]. */
export function ridgedNoise2D(x, y, octaves = 3, seed = 7331) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, y * freq, seed + i * 131) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.05;
  }
  return norm > 0 ? clamp01(sum / norm) : 0;
}

/** Layer 5: Build procedural HDRI sky descriptor, sun vector, horizon fog & IBL environment sampler. */
export function buildHdriSky(sunAngle = 0.42) {
  const sunX = Math.cos(sunAngle) * 0.72;
  const sunY = -Math.sin(sunAngle) * 0.62;
  const sunZ = 0.58;
  const sLen = Math.hypot(sunX, sunY, sunZ) || 1;
  const sunDir = { x: sunX / sLen, y: sunY / sLen, z: sunZ / sLen };

  const zenith = [14, 24, 58];
  const midSky = [44, 62, 108];
  const horizon = [208, 128, 86];
  const sunColor = [255, 224, 174];
  const groundBounce = [20, 32, 52];

  /** Sample procedural environment map in linear-ish sRGB [0..255] for PBR metallic reflections. */
  function sampleEnvMap(nx, ny, roughness = 0.25) {
    const skyT = clamp01(-ny * 0.85 + 0.35);
    const horizonBand = Math.pow(1 - Math.min(1, Math.abs(ny + 0.08) * 2.2), 2.4);
    const blur = clamp01(roughness);

    let r = ny < 0.05 ? mix(midSky[0], zenith[0], skyT) : mix(midSky[0], groundBounce[0], clamp01(ny * 2));
    let g = ny < 0.05 ? mix(midSky[1], zenith[1], skyT) : mix(midSky[1], groundBounce[1], clamp01(ny * 2));
    let b = ny < 0.05 ? mix(midSky[2], zenith[2], skyT) : mix(midSky[2], groundBounce[2], clamp01(ny * 2));

    r = mix(r, horizon[0], horizonBand * (0.78 - blur * 0.28));
    g = mix(g, horizon[1], horizonBand * (0.78 - blur * 0.28));
    b = mix(b, horizon[2], horizonBand * (0.78 - blur * 0.28));

    const dotSun = Math.max(0, nx * sunDir.x + ny * sunDir.y + 0.45 * sunDir.z);
    const specPow = mix(36, 3.5, blur);
    const sunLobe = Math.pow(dotSun, specPow) * (1.2 - blur * 0.7);
    r = Math.min(255, r + sunColor[0] * sunLobe * 0.85);
    g = Math.min(255, g + sunColor[1] * sunLobe * 0.78);
    b = Math.min(255, b + sunColor[2] * sunLobe * 0.65);

    return [Math.round(r), Math.round(g), Math.round(b)];
  }

  return {
    sunDir,
    zenith,
    midSky,
    horizon,
    sunColor,
    groundBounce,
    fogCss: 'rgba(176, 114, 88, 0.34)',
    sampleEnvMap,
  };
}

/** Layer 4: Physically inspired PBR surface shading helper (metallic/roughness + Schlick Fresnel + IBL). */
export function computePbrColor({
  albedo,
  metalness = 0.0,
  roughness = 0.5,
  normal = { x: 0, y: -0.4, z: 0.9 },
  sky,
  ao = 1.0,
}) {
  const nLen = Math.hypot(normal.x, normal.y, normal.z) || 1;
  const nx = normal.x / nLen;
  const ny = normal.y / nLen;
  const nz = normal.z / nLen;
  const L = sky.sunDir;

  const ndotl = Math.max(0, nx * L.x + ny * L.y + nz * L.z);
  const ndotv = Math.max(0.08, nz);

  // Reflect view vector (0,0,1) around normal for IBL lookup
  const rx = -2 * nz * nx;
  const ry = -2 * nz * ny;
  const env = sky.sampleEnvMap(rx, ry, roughness);

  // Fresnel F0 = mix(0.04, albedo, metalness)
  const f0r = mix(0.04, albedo[0] / 255, metalness);
  const f0g = mix(0.04, albedo[1] / 255, metalness);
  const f0b = mix(0.04, albedo[2] / 255, metalness);
  const schlick = Math.pow(1 - ndotv, 5);
  const fr = f0r + (1 - f0r) * schlick;
  const fg = f0g + (1 - f0g) * schlick;
  const fb = f0b + (1 - f0b) * schlick;

  // Diffuse scales down to 0 for pure metals so metals reflect environment rather than diffuse albedo
  const kd = (1 - metalness) * (0.28 + ndotl * 0.72);

  // Specular highlight (Blinn-Phong approximation tied to roughness)
  const hx = L.x;
  const hy = L.y;
  const hz = L.z + 1;
  const hLen = Math.hypot(hx, hy, hz) || 1;
  const ndoth = Math.max(0, (nx * hx + ny * hy + nz * hz) / hLen);
  const shininess = mix(96, 6, clamp01(roughness));
  const spec = Math.pow(ndoth, shininess) * mix(0.95, 0.14, clamp01(roughness));

  const outR = (albedo[0] * kd + env[0] * fr * mix(1.0, 0.45, roughness) + sky.sunColor[0] * spec * fr * 1.4) * ao;
  const outG = (albedo[1] * kd + env[1] * fg * mix(1.0, 0.45, roughness) + sky.sunColor[1] * spec * fg * 1.4) * ao;
  const outB = (albedo[2] * kd + env[2] * fb * mix(1.0, 0.45, roughness) + sky.sunColor[2] * spec * fb * 1.4) * ao;

  return [
    Math.min(255, Math.max(0, Math.round(outR))),
    Math.min(255, Math.max(0, Math.round(outG))),
    Math.min(255, Math.max(0, Math.round(outB))),
  ];
}

export function rgbCss(rgb, alpha = 1) {
  return alpha >= 1 ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` : `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

/**
 * Layer 1 + 4: Generate procedural wet basalt/titanium tile canvas, puddle mask, and Float32 roughness map.
 * Returns null canvas objects in headless Node tests without DOM.
 */
export function generateProceduralSurface(size = 256, sky = buildHdriSky()) {
  const heightField = new Float32Array(size * size);
  const wetnessField = new Float32Array(size * size);
  const roughnessField = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      const u = x / size;
      const v = y / size;
      // Seamless periodic sampling using wrapped domain offsets
      const macro = fbm2D(u * 4.0, v * 4.0, 4, 2027);
      const micro = ridgedNoise2D(u * 14.0, v * 14.0, 3, 4099);

      // Architectural basalt slab seams + brushed titanium border channels
      const tx = (u * 4) % 1;
      const ty = (v * 4) % 1;
      const seam = tx < 0.02 || ty < 0.02 || tx > 0.98 || ty > 0.98 ? 1 : 0;

      const h = seam ? 0.34 : clamp01(macro * 0.62 + micro * 0.38);
      heightField[idx] = h;

      // Rain puddles gather in low macro basins away from ridges
      const wet = clamp01((0.52 - macro) * 3.1 + (seam ? 0.32 : 0));
      wetnessField[idx] = wet;
      roughnessField[idx] = seam ? 0.22 : mix(0.8, 0.06, wet);
    }
  }

  if (typeof document === 'undefined') {
    return { size, heightField, wetnessField, roughnessField, tileCanvas: null, puddleCanvas: null };
  }

  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = size;
  tileCanvas.height = size;
  const tCtx = tileCanvas.getContext('2d');
  const tileImg = tCtx.createImageData(size, size);

  const puddleCanvas = document.createElement('canvas');
  puddleCanvas.width = size;
  puddleCanvas.height = size;
  const pCtx = puddleCanvas.getContext('2d');
  const puddleImg = pCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      const p4 = idx * 4;
      const hL = heightField[y * size + ((x - 1 + size) % size)];
      const hR = heightField[y * size + ((x + 1) % size)];
      const hU = heightField[((y - 1 + size) % size) * size + x];
      const hD = heightField[((y + 1) % size) * size + x];

      const normal = { x: (hL - hR) * 3.2, y: (hU - hD) * 3.2, z: 0.9 };
      const wet = wetnessField[idx];
      const rough = roughnessField[idx];
      const isSeam = rough === 0.22;

      const albedo = isSeam
        ? [52, 68, 92]
        : [
            mix(34, 18, wet) + heightField[idx] * 26,
            mix(44, 26, wet) + heightField[idx] * 28,
            mix(68, 46, wet) + heightField[idx] * 34,
          ];

      const col = computePbrColor({
        albedo,
        metalness: isSeam ? 0.62 : mix(0.08, 0.22, wet),
        roughness: isSeam ? 0.36 : rough,
        normal,
        sky,
        ao: isSeam ? 0.8 : 0.78 + heightField[idx] * 0.28,
      });

      tileImg.data[p4] = col[0];
      tileImg.data[p4 + 1] = col[1];
      tileImg.data[p4 + 2] = col[2];
      tileImg.data[p4 + 3] = 255;

      // Wet puddle alpha mask used for Layer 7 planar reflections
      const alpha = Math.round(clamp01((wet - 0.18) * 1.45) * 255);
      puddleImg.data[p4] = 255;
      puddleImg.data[p4 + 1] = 255;
      puddleImg.data[p4 + 2] = 255;
      puddleImg.data[p4 + 3] = alpha;
    }
  }

  tCtx.putImageData(tileImg, 0, 0);
  pCtx.putImageData(puddleImg, 0, 0);

  return { size, heightField, wetnessField, roughnessField, tileCanvas, puddleCanvas };
}
