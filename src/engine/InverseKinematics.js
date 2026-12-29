/**
 * Layer 2 (Analytical 2-Bone IK with Foot-Locking) & Layer 3 (Connected Body + Layered Wind Fur).
 * Draws unified organic-biomech creatures with PBR armor shaded against the live HDRI sky.
 */

import { computePbrColor, rgbCss } from './ProceduralTextures.js';

/**
 * Analytical Law-of-Cosines 2-bone IK solver.
 * Safely clamps reach to avoid NaN/popping when target is beyond max or inside min distance.
 */
export function solveTwoBoneIK(hipX, hipY, footX, footY, l1, l2, bendDir = 1) {
  const dx = footX - hipX;
  const dy = footY - hipY;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = Math.max(0.001, l1 + l2 - 0.01);
  const minReach = Math.max(0.001, Math.abs(l1 - l2) + 0.01);
  const dist = Math.min(maxReach, Math.max(minReach, rawDist || minReach));

  const baseAngle = Math.atan2(dy, dx);
  const cosAngle = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
  const clampedCos = Math.min(1, Math.max(-1, cosAngle));
  const hipOffset = Math.acos(clampedCos) * (bendDir >= 0 ? 1 : -1);

  const kneeAngle = baseAngle + hipOffset;
  const kneeX = hipX + Math.cos(kneeAngle) * l1;
  const kneeY = hipY + Math.sin(kneeAngle) * l1;

  const endX = hipX + Math.cos(baseAngle) * dist;
  const endY = hipY + Math.sin(baseAngle) * dist;

  return { kneeX, kneeY, footX: endX, footY: endY, dist, clamped: rawDist > maxReach };
}

/**
 * Articulated IK Creature Rig with world-space locked feet (zero foot sliding).
 * Feet remain pinned to the ground until torso travel exceeds strideLen, then lift in a parabolic arc.
 */
export class ArticulatedRig {
  constructor({ legDefs, strideLen = 38, stepDuration = 0.16, liftHeight = 14, onFootstep = null }) {
    this.legDefs = legDefs;
    this.strideLen = strideLen;
    this.stepDuration = stepDuration;
    this.liftHeight = liftHeight;
    this.onFootstep = onFootstep;

    this.x = 0;
    this.y = 0;
    this.facing = 1;
    this.legs = [];
    this.initialized = false;
  }

  reset(x, y, facing = 1) {
    this.x = x;
    this.y = y;
    this.facing = facing;
    this.legs = this.legDefs.map((d) => {
      const fx = x + d.restX * facing;
      const fy = y + d.restY;
      return {
        def: d,
        hipX: x + d.hipX * facing,
        hipY: y + d.hipY,
        footX: fx,
        footY: fy,
        stepZ: 0,
        stepping: false,
        stepT: 0,
        startX: fx,
        startY: fy,
        targetX: fx,
        targetY: fy,
        kneeX: fx,
        kneeY: fy - 12,
      };
    });
    this.initialized = true;
  }

  update(dt, x, y, vx = 0, vy = 0, facing = 1) {
    if (!this.initialized) this.reset(x, y, facing);
    this.x = x;
    this.y = y;
    this.facing = facing >= 0 ? 1 : -1;

    const leadX = Math.max(-24, Math.min(24, vx * 0.085));
    const leadY = Math.max(-14, Math.min(14, vy * 0.06));

    for (let i = 0; i < this.legs.length; i += 1) {
      const leg = this.legs[i];
      const d = leg.def;
      leg.hipX = x + d.hipX * this.facing;
      leg.hipY = y + d.hipY;

      const idealX = x + d.restX * this.facing + leadX;
      const idealY = y + d.restY + leadY;

      if (leg.stepping) {
        leg.stepT += dt / this.stepDuration;
        if (leg.stepT >= 1) {
          leg.stepT = 1;
          leg.stepping = false;
          leg.footX = leg.targetX;
          leg.footY = leg.targetY;
          leg.stepZ = 0;
          if (this.onFootstep) this.onFootstep(leg.footX, leg.footY, d.side || 0);
        } else {
          const s = leg.stepT * leg.stepT * (3 - 2 * leg.stepT);
          leg.footX = leg.startX + (leg.targetX - leg.startX) * s;
          leg.footY = leg.startY + (leg.targetY - leg.startY) * s;
          leg.stepZ = Math.sin(leg.stepT * Math.PI) * this.liftHeight;
        }
      } else {
        // Keep world-space foot locked on ground! Only trigger step when over-stretched and opposite pair is planted.
        const distFromIdeal = Math.hypot(leg.footX - idealX, leg.footY - idealY);
        const oppStepping = this.legs.some((other, idx) => idx !== i && other.def.group === d.group && other.stepping);
        if (distFromIdeal > this.strideLen && !oppStepping) {
          leg.stepping = true;
          leg.stepT = 0;
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          leg.targetX = idealX;
          leg.targetY = idealY;
        }
      }

      const solved = solveTwoBoneIK(
        leg.hipX,
        leg.hipY,
        leg.footX,
        leg.footY - leg.stepZ,
        d.l1,
        d.l2,
        d.bendDir * this.facing
      );
      leg.kneeX = solved.kneeX;
      leg.kneeY = solved.kneeY;
    }
  }
}

/**
 * Draw a connected, sculpted creature body with multi-shell wind-blown Fur (Layer 3),
 * analytical IK legs (Layer 2), and PBR metallic armor plates shaded against the HDRI sky (Layer 4).
 */
export function drawConnectedFurCreature(
  ctx,
  rig,
  {
    time = 0,
    vx = 0,
    vy = 0,
    furLayers = 6,
    sky,
    baseFur = [48, 86, 128],
    tipFur = [122, 232, 255],
    armorAlbedo = [176, 198, 224],
    accentColor = '#38e8ff',
    scale = 1,
    isBoss = false,
    isEcho = false,
    hitFlash = 0,
    drawLegs = true,
  }
) {
  const f = rig.facing;
  const cx = rig.x;
  const cy = rig.y;
  const windX = Math.sin(time * 2.1 + cy * 0.01) * 4.5 - vx * 0.018;
  const windY = Math.cos(time * 1.7 + cx * 0.01) * 2.0 - vy * 0.012;

  ctx.save();
  if (isEcho) {
    ctx.globalAlpha = 0.78 + Math.sin(time * 18) * 0.14;
  }

  // 1. Back-layer IK legs (far side from camera)
  if (drawLegs) {
    for (const leg of rig.legs) {
      if (leg.def.layer < 0) _drawLeg(ctx, leg, baseFur, accentColor, armorAlbedo, sky, 0.78, scale);
    }
  }

  // 2. Sweeping connected tail with fur shells
  const tailBaseX = cx - 22 * f * scale;
  const tailBaseY = cy - 4 * scale;
  const sway = Math.sin(time * 4.5) * 14 * scale;
  const tailTipX = tailBaseX - 38 * f * scale + windX * 2.2;
  const tailTipY = tailBaseY - 12 * scale + sway + windY * 1.4;

  for (let l = 0; l < furLayers; l += 1) {
    const t = furLayers === 1 ? 1 : l / (furLayers - 1);
    const col = [
      Math.round(baseFur[0] + (tipFur[0] - baseFur[0]) * t),
      Math.round(baseFur[1] + (tipFur[1] - baseFur[1]) * t),
      Math.round(baseFur[2] + (tipFur[2] - baseFur[2]) * t),
    ];
    const lit = computePbrColor({
      albedo: hitFlash > 0.2 ? [255, 255, 255] : col,
      metalness: 0.05,
      roughness: 0.76 - t * 0.15,
      normal: { x: 0.2 * f, y: -0.6, z: 0.7 },
      sky,
      ao: 0.55 + t * 0.5,
    });
    ctx.strokeStyle = rgbCss(lit, 0.9);
    ctx.lineCap = 'round';
    ctx.lineWidth = (15 - t * 7.5) * scale;
    ctx.beginPath();
    ctx.moveTo(tailBaseX, tailBaseY);
    ctx.quadraticCurveTo(
      tailBaseX - 18 * f * scale + windX * t * 1.4,
      tailBaseY - 16 * scale + sway * 0.5,
      tailTipX + windX * t * 1.5,
      tailTipY + windY * t
    );
    ctx.stroke();
  }

  // 3. Connected organic torso + neck + head silhouette rendered as N layered fur shells
  const bodyRx = (isBoss ? 36 : 27) * scale;
  const bodyRy = (isBoss ? 22 : 16) * scale;

  for (let l = 0; l < furLayers; l += 1) {
    const t = furLayers === 1 ? 1 : l / (furLayers - 1);
    const expand = t * (isBoss ? 7.5 : 5.5) * scale;
    const ox = windX * t * 0.85;
    const oy = windY * t * 0.55 - t * 1.2;

    const shellAlbedo = [
      Math.round(baseFur[0] + (tipFur[0] - baseFur[0]) * Math.pow(t, 1.15)),
      Math.round(baseFur[1] + (tipFur[1] - baseFur[1]) * Math.pow(t, 1.15)),
      Math.round(baseFur[2] + (tipFur[2] - baseFur[2]) * Math.pow(t, 1.15)),
    ];
    const lit = computePbrColor({
      albedo: hitFlash > 0.2 ? [255, 255, 255] : shellAlbedo,
      metalness: 0.04,
      roughness: 0.82 - t * 0.2,
      normal: { x: ox * 0.05, y: -0.55, z: 0.8 },
      sky,
      ao: 0.45 + t * 0.62,
    });

    ctx.fillStyle = rgbCss(lit);
    ctx.beginPath();
    // Torso
    ctx.ellipse(cx + ox, cy + oy, bodyRx + expand, bodyRy + expand * 0.85, -0.06 * f, 0, Math.PI * 2);
    // Neck bridge (keeps head seamlessly connected to torso)
    ctx.ellipse(cx + 18 * f * scale + ox * 0.8, cy - 11 * scale + oy, 13 * scale + expand * 0.6, 12 * scale + expand * 0.6, 0.35 * f, 0, Math.PI * 2);
    // Sculpted head
    ctx.ellipse(cx + 28 * f * scale + ox * 0.9, cy - 16 * scale + oy, (isBoss ? 18 : 14) * scale + expand * 0.55, (isBoss ? 14 : 11) * scale + expand * 0.55, -0.1 * f, 0, Math.PI * 2);
    ctx.fill();

    // Fine directional fur strand tufts along outer shells
    if (l >= Math.floor(furLayers * 0.45)) {
      ctx.strokeStyle = rgbCss(lit, 0.88);
      ctx.lineWidth = (1.9 - t * 0.6) * scale;
      const tuftCount = isBoss ? 12 : 9;
      ctx.beginPath();
      for (let k = 0; k < tuftCount; k += 1) {
        const a = -Math.PI * 0.95 + (k / (tuftCount - 1)) * Math.PI * 1.1;
        const bx = cx + Math.cos(a) * (bodyRx + expand * 0.55);
        const by = cy + Math.sin(a) * (bodyRy + expand * 0.55);
        const tx = bx + (Math.cos(a) * 5 + windX * 0.9) * (0.6 + t * 0.6);
        const ty = by + (Math.sin(a) * 4 + windY * 0.8) * (0.6 + t * 0.6);
        ctx.moveTo(bx, by);
        ctx.lineTo(tx, ty);
      }
      ctx.stroke();
    }
  }

  // 4. Connected ears / horns
  const headX = cx + 28 * f * scale;
  const headY = cy - 16 * scale;
  const earPbr = computePbrColor({
    albedo: hitFlash > 0.2 ? [255, 255, 255] : tipFur,
    metalness: 0.15,
    roughness: 0.45,
    normal: { x: 0.2 * f, y: -0.8, z: 0.55 },
    sky,
  });
  ctx.fillStyle = rgbCss(earPbr);
  ctx.beginPath();
  ctx.moveTo(headX - 5 * f * scale, headY - 8 * scale);
  ctx.lineTo(headX - 11 * f * scale + windX * 0.6, headY - 26 * scale);
  ctx.lineTo(headX + 4 * f * scale, headY - 12 * scale);
  ctx.closePath();
  ctx.fill();

  // 5. Sleek curved PBR metallic shoulder saddle + glowing spine core & visor (Layer 4 & 10)
  const armorCol = computePbrColor({
    albedo: hitFlash > 0.2 ? [255, 255, 255] : armorAlbedo,
    metalness: 0.9,
    roughness: 0.18,
    normal: { x: -0.25 * f, y: -0.7, z: 0.7 },
    sky,
  });
  const armorDark = computePbrColor({
    albedo: [armorAlbedo[0] * 0.45, armorAlbedo[1] * 0.45, armorAlbedo[2] * 0.48],
    metalness: 0.85,
    roughness: 0.34,
    normal: { x: 0.3 * f, y: 0.2, z: 0.9 },
    sky,
  });
  ctx.fillStyle = rgbCss(armorCol);
  ctx.strokeStyle = rgbCss(armorDark);
  ctx.lineWidth = 1.4 * scale;
  ctx.beginPath();
  ctx.moveTo(cx - 12 * f * scale, cy - bodyRy * 0.78);
  ctx.quadraticCurveTo(cx + 4 * f * scale, cy - bodyRy * 1.12, cx + 17 * f * scale, cy - bodyRy * 0.52);
  ctx.quadraticCurveTo(cx + 11 * f * scale, cy + 2 * scale, cx - 8 * f * scale, cy - 1 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing emissive visor / energy core strip
  ctx.fillStyle = accentColor;
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.ellipse(headX + 8 * f * scale, headY - 1 * scale, 5.2 * scale, 2.2 * scale, -0.18 * f, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(cx - 5 * f * scale, cy - 11 * scale, 10 * f * scale, 2.8 * scale, 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // 6. Front-layer IK legs (near side)
  if (drawLegs) {
    for (const leg of rig.legs) {
      if (leg.def.layer >= 0) _drawLeg(ctx, leg, tipFur, accentColor, armorAlbedo, sky, 1.0, scale);
    }
  }

  ctx.restore();
}

function _drawLeg(ctx, leg, furRgb, accentColor, armorAlbedo, sky, shade, scale) {
  const limbPbr = computePbrColor({
    albedo: [furRgb[0] * shade, furRgb[1] * shade, furRgb[2] * shade],
    metalness: 0.14,
    roughness: 0.56,
    normal: { x: 0.15, y: -0.5, z: 0.8 },
    sky,
  });
  const jointPbr = computePbrColor({
    albedo: armorAlbedo,
    metalness: 0.9,
    roughness: 0.22,
    normal: { x: 0, y: -0.7, z: 0.7 },
    sky,
  });

  // Upper leg (thigh)
  ctx.strokeStyle = rgbCss(limbPbr);
  ctx.lineCap = 'round';
  ctx.lineWidth = 7.5 * scale;
  ctx.beginPath();
  ctx.moveTo(leg.hipX, leg.hipY);
  ctx.lineTo(leg.kneeX, leg.kneeY);
  ctx.stroke();

  // Lower leg (shin)
  ctx.lineWidth = 5.5 * scale;
  ctx.beginPath();
  ctx.moveTo(leg.kneeX, leg.kneeY);
  ctx.lineTo(leg.footX, leg.footY - leg.stepZ);
  ctx.stroke();

  // Metallic PBR knee joint
  ctx.fillStyle = rgbCss(jointPbr);
  ctx.beginPath();
  ctx.arc(leg.kneeX, leg.kneeY, 3.6 * scale, 0, Math.PI * 2);
  ctx.fill();

  // Grounded emissive claw pad
  ctx.fillStyle = leg.stepping ? accentColor : rgbCss(jointPbr);
  ctx.beginPath();
  ctx.ellipse(leg.footX, leg.footY - leg.stepZ, 4.8 * scale, 2.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Player Vanguard Arrow Fighter — sleek brushed-titanium swept delta interceptor (matches v1 arrow silhouette)
 * with PBR HDRI sky reflections, IK-articulated stabilizer fin struts, and N-layer animated ionized contrail plumes.
 */
export function drawVanguardSpacecraft(
  ctx,
  {
    x,
    y,
    vx = 0,
    vy = 0,
    facing = 1,
    angle = 0,
    time = 0,
    sky,
    plumeLayers = 6,
    accentColor = '#38e8ff',
    hitFlash = 0,
    poweredDown = 0,
    scale = 1,
    legs = null,
  }
) {
  const f = facing >= 0 ? 1 : -1;
  const speed = Math.hypot(vx, vy);
  const thrust = poweredDown > 0.2 ? Math.max(0.08, 1 - poweredDown) : 0.72 + Math.min(1.1, speed / 420);
  const bank = Math.max(-0.22, Math.min(0.22, vy * 0.00045 * f)) + angle * 0.35;
  const wingSweep = Math.min(10, speed * 0.02);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(bank);
  ctx.scale(f * scale, scale);

  // Subtle IK-driven mechanical stabilizer struts underneath wings
  if (legs && legs.length) {
    const strutCol = computePbrColor({
      albedo: [108, 134, 168],
      metalness: 0.85,
      roughness: 0.28,
      normal: { x: 0, y: -0.4, z: 0.9 },
      sky,
      ao: 0.85,
    });
    ctx.strokeStyle = rgbCss(strutCol, 0.8);
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < Math.min(2, legs.length); i += 1) {
      const l = legs[i];
      const sway = (l.stepZ || 0) * 0.35;
      ctx.beginPath();
      ctx.moveTo(-10, 6 + i * 2);
      ctx.lineTo(-22 - wingSweep * 0.5, 16 + i * 5 - sway);
      ctx.stroke();
    }
  }

  // Layered ionized plasma contrail / engine plume (reuses N adaptive layers for performance scaling)
  const windY = Math.sin(time * 22) * 2.5;
  const plumeLen = (24 + Math.sin(time * 32) * 6) * thrust + Math.min(26, speed * 0.04);
  for (let i = 0; i < plumeLayers; i += 1) {
    const t = plumeLayers === 1 ? 1 : i / (plumeLayers - 1);
    const len = plumeLen * (1 - t * 0.42);
    const halfH = (11 - t * 5.8) * Math.max(0.35, thrust);
    ctx.fillStyle = poweredDown > 0.35
      ? `rgba(148, 160, 186, ${(0.18 + t * 0.14) * (1 - poweredDown * 0.4)})`
      : t > 0.65
        ? `rgba(235, 252, 255, ${0.42 + t * 0.35})`
        : `rgba(56, 232, 255, ${0.18 + t * 0.25})`;
    ctx.beginPath();
    ctx.moveTo(-16, -halfH);
    ctx.quadraticCurveTo(-18 - len * 0.55, windY * (1 - t), -18 - len, windY * 0.6);
    ctx.quadraticCurveTo(-18 - len * 0.55, windY * (1 - t), -16, halfH);
    ctx.closePath();
    ctx.fill();
  }

  // Main brushed-titanium PBR arrow delta hull
  const upperHull = computePbrColor({
    albedo: hitFlash > 0.2 ? [255, 120, 145] : poweredDown > 0.2 ? [94, 108, 126] : [196, 218, 242],
    metalness: 0.92,
    roughness: 0.18,
    normal: { x: 0.15, y: -0.72, z: 0.68 },
    sky,
  });
  const lowerHull = computePbrColor({
    albedo: hitFlash > 0.2 ? [200, 72, 100] : poweredDown > 0.2 ? [48, 58, 74] : [56, 98, 142],
    metalness: 0.88,
    roughness: 0.3,
    normal: { x: -0.1, y: 0.52, z: 0.85 },
    sky,
  });

  // Top swept arrow wing
  ctx.fillStyle = rgbCss(upperHull);
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.lineTo(-18 - wingSweep, -22);
  ctx.lineTo(-11, -3);
  ctx.closePath();
  ctx.fill();

  // Lower swept arrow wing
  ctx.fillStyle = rgbCss(lowerHull);
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.lineTo(-18 - wingSweep, 22);
  ctx.lineTo(-11, 3);
  ctx.closePath();
  ctx.fill();

  // Razor leading edge rim highlight
  ctx.strokeStyle = poweredDown > 0.3 ? 'rgba(150,165,185,0.5)' : accentColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-18 - wingSweep, -22);
  ctx.lineTo(34, 0);
  ctx.lineTo(-18 - wingSweep, 22);
  ctx.stroke();

  // Emissive center cockpit canopy
  ctx.fillStyle = poweredDown > 0.3 ? '#6c7c92' : '#e6fdff';
  ctx.shadowColor = poweredDown > 0.3 ? 'transparent' : accentColor;
  ctx.shadowBlur = poweredDown > 0.3 ? 0 : 12;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-1, -5.5);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-1, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.restore();
}

/**
 * 6 Distinct Sci-Fi Enemy Spacecraft & Missile Archetypes (calm hover, crisp silhouette, PBR HDRI sheen).
 */
export function drawEnemySpacecraft(
  ctx,
  {
    x,
    y,
    vx = 0,
    facing = -1,
    time = 0,
    sky,
    archetype = 'sentinel',
    color = '#38e8ff',
    plumeLayers = 5,
    isBoss = false,
    isEcho = false,
    isHighYield = false,
    hitFlash = 0,
    scale = 1,
  }
) {
  const f = facing >= 0 ? 1 : -1;
  const s = scale * (isBoss ? 1.24 : 1.0);
  const hullBase = isEcho
    ? [124, 72, 178]
    : archetype === 'colossus'
      ? [168, 120, 88]
      : archetype === 'weaver'
        ? [116, 86, 176]
        : archetype === 'hydra'
          ? [164, 78, 108]
          : archetype === 'oracle'
            ? [68, 152, 134]
            : [132, 154, 186];

  const topPbr = computePbrColor({
    albedo: hitFlash > 0.2 ? [255, 255, 255] : hullBase,
    metalness: 0.88,
    roughness: 0.22,
    normal: { x: -0.25, y: -0.68, z: 0.68 },
    sky,
  });
  const sidePbr = computePbrColor({
    albedo: hitFlash > 0.2 ? [255, 220, 220] : [hullBase[0] * 0.52, hullBase[1] * 0.52, hullBase[2] * 0.58],
    metalness: 0.84,
    roughness: 0.34,
    normal: { x: 0.2, y: 0.55, z: 0.8 },
    sky,
  });

  ctx.save();
  if (isEcho) ctx.globalAlpha = 0.74 + Math.sin(time * 16) * 0.14;
  ctx.translate(x, y);
  ctx.scale(f * s, s);

  // Subtle idle thruster plume behind every enemy craft
  const pLen = 18 + Math.sin(time * 24) * 4 + Math.min(18, Math.abs(vx) * 0.03);
  for (let i = 0; i < Math.max(2, plumeLayers - 2); i += 1) {
    const t = i / Math.max(1, plumeLayers - 2);
    ctx.fillStyle = isEcho ? `rgba(196,125,255,${0.2 + t * 0.18})` : `${color}${t > 0.5 ? '77' : '38'}`;
    ctx.beginPath();
    ctx.moveTo(-26, -(8 - t * 4));
    ctx.lineTo(-28 - pLen * (1 - t * 0.35), 0);
    ctx.lineTo(-26, 8 - t * 4);
    ctx.closePath();
    ctx.fill();
  }

  if (archetype === 'colossus' || archetype === 'leviathan') {
    // Elongated Armored Cruise Missile / Capital Dreadnought
    ctx.fillStyle = rgbCss(topPbr);
    ctx.beginPath();
    ctx.moveTo(42, 0);
    ctx.quadraticCurveTo(28, -16, -18, -15);
    ctx.lineTo(-32, -26);
    ctx.lineTo(-26, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = rgbCss(sidePbr);
    ctx.beginPath();
    ctx.moveTo(42, 0);
    ctx.quadraticCurveTo(28, 16, -18, 15);
    ctx.lineTo(-32, 26);
    ctx.lineTo(-26, 0);
    ctx.closePath();
    ctx.fill();

    // Emissive warhead collar rings
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(14, -13);
    ctx.lineTo(14, 13);
    ctx.moveTo(-6, -14);
    ctx.lineTo(-6, 14);
    ctx.stroke();

    if (isBoss) {
      // Dreadnought secondary command bridge & side pods
      ctx.fillStyle = rgbCss(topPbr);
      ctx.fillRect(-14, -22, 22, 10);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-10, -20, 14, 3.2);
    }
  } else if (archetype === 'weaver') {
    // Crescent Pulse Frigate
    ctx.fillStyle = rgbCss(topPbr);
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.quadraticCurveTo(-4, -30, -30, -24);
    ctx.lineTo(-14, 0);
    ctx.lineTo(-30, 24);
    ctx.quadraticCurveTo(-4, 30, 30, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (archetype === 'hydra') {
    // Twin-pod Missile Carrier Cruiser
    ctx.fillStyle = rgbCss(topPbr);
    ctx.beginPath();
    ctx.moveTo(32, 0);
    ctx.lineTo(-20, -14);
    ctx.lineTo(-26, 0);
    ctx.lineTo(-20, 14);
    ctx.closePath();
    ctx.fill();

    // Flanking mini-rocket pods
    [-26, 26].forEach((py) => {
      ctx.fillStyle = rgbCss(sidePbr);
      ctx.beginPath();
      ctx.moveTo(20, py);
      ctx.lineTo(-16, py - 5);
      ctx.lineTo(-16, py + 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillRect(-4, py - 1.5, 12, 3);
    });
  } else if (archetype === 'oracle') {
    // Triangular Orbital Command Vessel
    ctx.fillStyle = rgbCss(topPbr);
    ctx.beginPath();
    ctx.moveTo(34, 0);
    ctx.lineTo(-24, -26);
    ctx.lineTo(-16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgbCss(sidePbr);
    ctx.beginPath();
    ctx.moveTo(34, 0);
    ctx.lineTo(-24, 26);
    ctx.lineTo(-16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Sentinel Stealth Chevron Drone
    ctx.fillStyle = rgbCss(topPbr);
    ctx.beginPath();
    ctx.moveTo(32, 0);
    ctx.lineTo(-14, -22);
    ctx.lineTo(-28, -10);
    ctx.lineTo(-16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgbCss(sidePbr);
    ctx.beginPath();
    ctx.moveTo(32, 0);
    ctx.lineTo(-14, 22);
    ctx.lineTo(-28, 10);
    ctx.lineTo(-16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-14, -22);
    ctx.lineTo(32, 0);
    ctx.lineTo(-14, 22);
    ctx.stroke();
  }

  // Glowing reactor eye / sensor core
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.ellipse(8, 0, 7, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.restore();

  // High-yield exam crown beacon above spacecraft
  if (isHighYield && !isEcho) {
    ctx.save();
    ctx.translate(x, y - 44 * s);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-12, 5);
    ctx.lineTo(-8, -4);
    ctx.lineTo(0, 1);
    ctx.lineTo(8, -4);
    ctx.lineTo(12, 5);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}
