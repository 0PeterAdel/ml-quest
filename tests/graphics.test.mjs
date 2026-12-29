import test from 'node:test';
import assert from 'node:assert/strict';
import {
  valueNoise2D,
  fbm2D,
  ridgedNoise2D,
  buildHdriSky,
  computePbrColor,
  generateProceduralSurface,
} from '../src/engine/ProceduralTextures.js';
import { solveTwoBoneIK, ArticulatedRig } from '../src/engine/InverseKinematics.js';
import { AdaptiveQualityGovernor, QUALITY_TIERS } from '../src/engine/CinematicGameCanvas.js';

test('Procedural noise is deterministic and strictly bounded [0, 1]', () => {
  for (let i = 0; i < 40; i += 1) {
    const x = i * 0.37;
    const y = i * 0.53;
    const v1 = valueNoise2D(x, y, 42);
    const v2 = valueNoise2D(x, y, 42);
    assert.equal(v1, v2);
    assert.ok(v1 >= 0 && v1 <= 1);
    const f = fbm2D(x, y, 4, 1337);
    assert.ok(f >= 0 && f <= 1);
    const r = ridgedNoise2D(x, y, 3, 7331);
    assert.ok(r >= 0 && r <= 1);
  }
});

test('PBR shading produces non-black metallic reflections using HDRI env map', () => {
  const sky = buildHdriSky(0.42);
  const env = sky.sampleEnvMap(0.2, -0.35, 0.2);
  assert.ok(env[0] + env[1] + env[2] > 60, 'Env map radiance should be positive');

  const metal = computePbrColor({
    albedo: [200, 212, 232],
    metalness: 0.95,
    roughness: 0.18,
    normal: { x: 0.1, y: -0.6, z: 0.78 },
    sky,
  });
  assert.ok(metal[0] + metal[1] + metal[2] > 100, 'Metallic PBR surface must reflect sky instead of turning black');

  const surf = generateProceduralSurface(64, sky);
  assert.equal(surf.heightField.length, 64 * 64);
  assert.equal(surf.wetnessField.length, 64 * 64);
  assert.equal(surf.roughnessField.length, 64 * 64);
});

test('Analytical 2-bone IK solver matches target distance and clamps safely beyond reach', () => {
  const res = solveTwoBoneIK(0, 0, 30, 10, 24, 24, 1);
  assert.equal(res.clamped, false);
  const d1 = Math.hypot(res.kneeX - 0, res.kneeY - 0);
  const d2 = Math.hypot(res.footX - res.kneeX, res.footY - res.kneeY);
  assert.ok(Math.abs(d1 - 24) < 0.05);
  assert.ok(Math.abs(d2 - 24) < 0.05);

  const far = solveTwoBoneIK(0, 0, 500, 500, 20, 20, -1);
  assert.equal(far.clamped, true);
  assert.ok(Number.isFinite(far.kneeX) && Number.isFinite(far.kneeY));
  assert.ok(Math.hypot(far.footX, far.footY) <= 40.01);
});

test('ArticulatedRig keeps planted feet locked (zero sliding) and emits footsteps on touchdown', () => {
  const steps = [];
  const rig = new ArticulatedRig({
    legDefs: [
      { group: 0, layer: 1, hipX: -10, hipY: 6, restX: -14, restY: 36, l1: 22, l2: 22, bendDir: -1 },
      { group: 1, layer: 1, hipX: 10, hipY: 6, restX: 14, restY: 36, l1: 22, l2: 22, bendDir: 1 },
    ],
    strideLen: 30,
    stepDuration: 0.1,
    liftHeight: 12,
    onFootstep: (fx, fy) => steps.push({ fx, fy }),
  });

  rig.reset(100, 100, 1);
  const startFoot0X = rig.legs[0].footX;

  // Small torso move within strideLen -> foot must stay completely pinned (0 sliding!)
  rig.update(0.016, 112, 100, 60, 0, 1);
  assert.equal(rig.legs[0].footX, startFoot0X);

  // Move torso far past strideLen and step forward in time -> triggers step & emits footstep
  for (let i = 0; i < 15; i += 1) {
    rig.update(0.02, 152, 100, 120, 0, 1);
  }
  assert.ok(steps.length >= 1, 'Expected footstep callback on IK touchdown');
  assert.ok(rig.legs[0].footX > startFoot0X + 20, 'Foot should advance cleanly after stepping');
});

test('AdaptiveQualityGovernor steps down under load without losing quality tier definitions', () => {
  const gov = new AdaptiveQualityGovernor('ULTRA');
  // Simulate slow frames (~20 FPS -> 0.05s)
  for (let i = 0; i < 80; i += 1) gov.recordFrame(0.05);
  assert.ok(gov.tierKey === 'HIGH' || gov.tierKey === 'BALANCED');
  assert.ok(QUALITY_TIERS[gov.tierKey].furLayers >= 3, 'Fur layer stays active even at lowest tier');
});
