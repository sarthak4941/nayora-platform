"use client";

import React, { useEffect, useRef } from "react";

interface HeroGateway3DProps {
  entering: boolean;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  speed: number;
  size: number;
  tone: "teal" | "brass" | "graphite";
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  swirlSign: number;
}

interface ProjectedParticle {
  x: number;
  y: number;
  z: number;
  tone: Particle["tone"];
  prox: number;
}

/**
 * Interactive 3D architectural pathway rings, connecting lines & coordinate motes canvas.
 * Preserves NAYORA's serene Warm Ivory / Cream, Teal, and Soft Brass geometry at rest,
 * while transforming the cursor into a continuous magnetic/gravitational force field:
 * - Concentric orbital rings shift in 3D parallax, counter-rotate, tilt, and elastically
 *   bend & shear smoothly around the moving cursor across the entire hero
 * - Perspective pathway lines and active magnetic connecting filaments bend in 3D depth
 * - Existing coordinate particles are gathered, swirled in orbital trajectories, subtly
 *   elongated along their flow velocity, and spring smoothly back home when cursor stops
 * - Mobile / touch & prefers-reduced-motion remain calm and non-intrusive
 */
export function HeroGateway3D({ entering }: HeroGateway3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const enteringRef = useRef(entering);

  useEffect(() => {
    enteringRef.current = entering;
  }, [entering]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarseQuery = window.matchMedia("(pointer: coarse)");
    let reducedMotion = motionQuery.matches;
    let isCoarsePointer = coarseQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let isMobile = false;
    let isInViewport = true;
    let rafId = 0;
    let lastTs = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(320, rect.width || window.innerWidth);
      height = Math.max(420, rect.height || window.innerHeight);
      isMobile = width < 768;
      dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    // Cursor force-field & spring state
    let cursorInsideHero = false;
    let hasPointerSample = false;
    let rawCursorX = width * 0.5;
    let rawCursorY = height * 0.48;
    let magnetX = rawCursorX;
    let magnetY = rawCursorY;
    let magnetVx = 0;
    let magnetVy = 0;
    let pointerVelX = 0;
    let pointerVelY = 0;
    let smoothNormX = 0;
    let smoothNormY = 0;
    let magneticField = 0;
    let motionEnergy = 0;
    let wavePhase = 0;
    let lastMoveTs = 0;
    let lastPointerEventTs = performance.now();

    const clamp = (val: number, min: number, max: number) =>
      Math.max(min, Math.min(max, val));

    const resetPointerActivity = () => {
      cursorInsideHero = false;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion || isMobile || isCoarsePointer || e.pointerType === "touch") {
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const margin = 48;
      const inside =
        e.clientX >= rect.left - margin &&
        e.clientX <= rect.right + margin &&
        e.clientY >= rect.top - margin &&
        e.clientY <= rect.bottom + margin;

      if (!inside) {
        resetPointerActivity();
        return;
      }

      const now = performance.now();
      const localX = clamp(e.clientX - rect.left, 0, Math.max(1, rect.width));
      const localY = clamp(e.clientY - rect.top, 0, Math.max(1, rect.height));
      const dtEvent = Math.max(0.004, Math.min(0.1, (now - lastPointerEventTs) / 1000));
      lastPointerEventTs = now;

      if (!hasPointerSample) {
        magnetX = localX;
        magnetY = localY;
        hasPointerSample = true;
      } else {
        const instVx = clamp((localX - rawCursorX) / dtEvent, -1400, 1400);
        const instVy = clamp((localY - rawCursorY) / dtEvent, -1400, 1400);
        pointerVelX = pointerVelX * 0.58 + instVx * 0.42;
        pointerVelY = pointerVelY * 0.58 + instVy * 0.42;
        const speed = Math.hypot(instVx, instVy);
        motionEnergy = clamp(Math.max(motionEnergy, speed / 550), 0, 1.35);
      }

      rawCursorX = localX;
      rawCursorY = localY;
      lastMoveTs = now;
      cursorInsideHero = true;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("blur", resetPointerActivity);
    document.documentElement.addEventListener("mouseleave", resetPointerActivity);

    // Existing concentric rings & existing particle distribution (no extra dot spam)
    const RING_COUNT = 10;
    const DEPTH_MAX = 9.5;
    const ringZ = Array.from(
      { length: RING_COUNT },
      (_, i) => 0.85 + (i / RING_COUNT) * DEPTH_MAX
    );

    const particleCount = isMobile ? 14 : 30;
    const tones: Particle["tone"][] = ["teal", "brass", "graphite"];
    const particles: Particle[] = Array.from(
      { length: particleCount },
      (_, i) => {
        const angle = ((i * 137.5) % 360) * (Math.PI / 180);
        const radius = 0.65 + ((i * 17) % 100) / 62;
        return {
          x: Math.cos(angle) * radius * 1.4,
          y: Math.sin(angle) * radius * 0.85,
          z: 1.7 + ((i * 7) % 76) / 10,
          speed: 0.34 + (i % 4) * 0.1,
          size: 1.15 + (i % 3) * 0.45,
          tone: tones[i % tones.length],
          ox: 0,
          oy: 0,
          vx: 0,
          vy: 0,
          swirlSign: i % 2 === 0 ? 1 : -1,
        };
      }
    );

    let warpFactor = 1;
    let time = 0;

    const project = (
      x3: number,
      y3: number,
      z3: number,
      focal: number,
      cx: number,
      cy: number
    ) => {
      const safeZ = Math.max(0.22, z3);
      const scale = focal / safeZ;
      return {
        x: cx + x3 * scale,
        y: cy + y3 * scale,
      };
    };

    const SEGMENTS = 84;
    const projectedParticles: ProjectedParticle[] = [];

    const drawFrame = (ts: number) => {
      rafId = 0;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const interactiveAllowed = !reducedMotion && !isMobile && !isCoarsePointer;
      const idleElapsed = ts - lastMoveTs;
      const isCursorMoving =
        interactiveAllowed && cursorInsideHero && hasPointerSample && idleElapsed < 320;

      const theme = document.documentElement.dataset.theme || "cream";
      const isDark = theme === "dark";

      const isEntering = enteringRef.current;
      const targetWarp = isEntering ? 14 : 1;
      warpFactor += (targetWarp - warpFactor) * (isEntering ? 0.14 : 0.08);

      if (!reducedMotion) {
        time += dt * (0.55 + warpFactor * 0.35);
        wavePhase += dt * (3.6 + motionEnergy * 2.5);
      }

      if (!interactiveAllowed) {
        magneticField = 0;
        motionEnergy = 0;
        smoothNormX = 0;
        smoothNormY = 0;
        pointerVelX = 0;
        pointerVelY = 0;
      } else {
        // Spring-smooth magnet center toward active cursor (or smoothly home when cursor stops)
        const targetField = isCursorMoving ? 1 : 0;
        const fieldRate = targetField > magneticField ? 10.5 : 2.3;
        magneticField += (targetField - magneticField) * (1 - Math.exp(-fieldRate * dt));
        if (targetField === 0 && magneticField < 0.0015) {
          magneticField = 0;
        }

        const goalX = isCursorMoving ? rawCursorX : width * 0.5;
        const goalY = isCursorMoving ? rawCursorY : height * 0.48;
        const mStiffness = isCursorMoving ? 95 : 18;
        const mDamp = Math.exp(-(isCursorMoving ? 13 : 5.2) * dt);
        magnetVx = (magnetVx + (goalX - magnetX) * mStiffness * dt) * mDamp;
        magnetVy = (magnetVy + (goalY - magnetY) * mStiffness * dt) * mDamp;
        magnetX += magnetVx * dt;
        magnetY += magnetVy * dt;

        const targetNormX = isCursorMoving
          ? clamp((magnetX / Math.max(1, width) - 0.5) * 2, -1.2, 1.2)
          : 0;
        const targetNormY = isCursorMoving
          ? clamp((magnetY / Math.max(1, height) - 0.5) * 2, -1.2, 1.2)
          : 0;

        const normAlpha = 1 - Math.exp(-(isCursorMoving ? 6.5 : 2.5) * dt);
        smoothNormX += (targetNormX - smoothNormX) * normAlpha;
        smoothNormY += (targetNormY - smoothNormY) * normAlpha;

        if (!isCursorMoving) {
          pointerVelX *= Math.exp(-5.0 * dt);
          pointerVelY *= Math.exp(-5.0 * dt);
          motionEnergy *= Math.exp(-3.0 * dt);
        } else {
          motionEnergy *= Math.exp(-1.8 * dt);
        }
      }

      const cx = width * 0.5 + smoothNormX * (isMobile ? 0 : 48) * magneticField;
      const cy = height * 0.48 + smoothNormY * (isMobile ? 0 : 32) * magneticField;
      const focal = Math.min(width, height) * 0.68;

      // Broad continuous magnetic lens radius covering major portions of hero from any cursor spot
      const fieldRadius = Math.max(300, Math.min(width, height) * 0.52);

      // Continuous local 3D curve distortion: radial gravitational bow + tangential swirl + fluid wave
      const warpCurvePoint = (
        px: number,
        py: number,
        depthFactor: number,
        swirlSign: number
      ) => {
        if (magneticField <= 0.002 || !interactiveAllowed || !hasPointerSample) {
          return { x: px, y: py, prox: 0 };
        }
        const dx = px - magnetX;
        const dy = py - magnetY;
        const dist = Math.hypot(dx, dy);
        if (dist >= fieldRadius) {
          return { x: px, y: py, prox: 0 };
        }
        const w = 0.5 * (1 + Math.cos((Math.PI * dist) / fieldRadius));
        const invSmooth = 1 / Math.hypot(dx, dy, 46);
        const speedMag = Math.hypot(pointerVelX, pointerVelY);
        const swirlSpin =
          (26 + Math.min(28, speedMag * 0.035)) *
          swirlSign *
          w *
          magneticField *
          depthFactor;
        const fluidWave =
          Math.sin(dist * 0.024 - wavePhase) *
          (9 + motionEnergy * 9) *
          w *
          magneticField *
          depthFactor;
        const radialAmp =
          64 * w * magneticField * depthFactor + fluidWave;
        const wakeX = pointerVelX * 0.028 * w * magneticField * depthFactor;
        const wakeY = pointerVelY * 0.028 * w * magneticField * depthFactor;

        return {
          x:
            px +
            dx * invSmooth * radialAmp +
            -dy * invSmooth * swirlSpin +
            wakeX,
          y:
            py +
            dy * invSmooth * radialAmp +
            dx * invSmooth * swirlSpin +
            wakeY,
          prox: w,
        };
      };

      ctx.clearRect(0, 0, width, height);

      // Subtle architectural surface tint behind central search horizon (restrained, zero neon blob)
      const horizonWash = ctx.createRadialGradient(
        cx,
        cy,
        24,
        cx,
        cy,
        Math.max(width, height) * 0.42
      );
      if (isDark) {
        horizonWash.addColorStop(0, "rgba(104, 158, 147, 0.09)");
        horizonWash.addColorStop(0.55, "rgba(216, 182, 106, 0.035)");
        horizonWash.addColorStop(1, "rgba(18, 26, 36, 0)");
      } else {
        horizonWash.addColorStop(0, "rgba(250, 249, 245, 0.62)");
        horizonWash.addColorStop(0.55, "rgba(234, 230, 220, 0.25)");
        horizonWash.addColorStop(1, "rgba(243, 240, 231, 0)");
      }
      ctx.fillStyle = horizonWash;
      ctx.fillRect(0, 0, width, height);

      // Continuous subtle gravitational horizon contour moving with cursor (fades cleanly to 0 at idle)
      if (interactiveAllowed && hasPointerSample && magneticField > 0.02) {
        const gravGrad = ctx.createRadialGradient(
          magnetX,
          magnetY,
          10,
          magnetX,
          magnetY,
          fieldRadius * 0.72
        );
        if (isDark) {
          gravGrad.addColorStop(0, `rgba(104, 158, 147, ${0.075 * magneticField})`);
          gravGrad.addColorStop(0.5, `rgba(216, 182, 106, ${0.03 * magneticField})`);
          gravGrad.addColorStop(1, "rgba(18, 26, 36, 0)");
        } else {
          gravGrad.addColorStop(0, `rgba(86, 135, 125, ${0.055 * magneticField})`);
          gravGrad.addColorStop(0.5, `rgba(176, 137, 56, ${0.025 * magneticField})`);
          gravGrad.addColorStop(1, "rgba(243, 240, 231, 0)");
        }
        ctx.fillStyle = gravGrad;
        ctx.fillRect(
          magnetX - fieldRadius,
          magnetY - fieldRadius,
          fieldRadius * 2,
          fieldRadius * 2
        );
      }

      // 1. Existing Concentric Orbital Rings with 3D depth parallax, local rotation & curve deformation
      const ringAdvance = reducedMotion ? 0 : dt * 0.45 * warpFactor;
      const sortedRings = ringZ
        .map((z, idx) => {
          let nextZ = z - ringAdvance;
          if (nextZ < 0.55) nextZ += DEPTH_MAX;
          ringZ[idx] = nextZ;
          return { z: nextZ, idx };
        })
        .sort((a, b) => b.z - a.z);

      const ringAnchors: Array<{ x: number; y: number; toneIdx: number; prox: number }> = [];

      for (const { z, idx } of sortedRings) {
        const normDepth = 1 - z / DEPTH_MAX;
        const alphaBase =
          Math.max(0, Math.min(1, normDepth * 1.1)) * (z < 1.3 ? z / 1.3 : 1);
        let alpha = alphaBase * (isDark ? 0.24 : 0.22) * (isEntering ? 1.3 : 1);
        if (alpha <= 0.01) continue;

        // Strong depth-differentiated 3D parallax so rings visibly fan in 3D as cursor moves
        const parallaxFactor = 1.4 - (z / DEPTH_MAX) * 1.65;
        const ringCx =
          width * 0.5 +
          smoothNormX * (isMobile ? 0 : 88 * parallaxFactor) * magneticField;
        const ringCy =
          height * 0.48 +
          smoothNormY * (isMobile ? 0 : 58 * parallaxFactor) * magneticField;

        const parity = idx % 2 === 0 ? 1 : -1;
        // Local gimbal rotation driven smoothly by cursor offset & swirl
        const cursorAngleTilt =
          magneticField *
          ((smoothNormX * 0.14 + smoothNormY * 0.1 * parity) * (0.45 + 0.14 * z));
        const twist = Math.sin(time * 0.35 + z * 0.32) * 0.045 + cursorAngleTilt;

        // Subtle 3D foreshortening tilt as cursor approaches edges
        const tiltScaleX =
          1 - Math.abs(smoothNormX) * 0.055 * magneticField * (0.5 + normDepth * 0.5);
        const tiltScaleY =
          1 - Math.abs(smoothNormY) * 0.055 * magneticField * (0.5 + normDepth * 0.5);
        const ringRadiusX = 1.62 * tiltScaleX;
        const ringRadiusY = 0.98 * tiltScaleY;

        const depthBendFactor = Math.max(0.4, Math.min(1.25, 2.3 / Math.sqrt(z)));
        let maxRingProx = 0;

        ctx.beginPath();
        for (let s = 0; s <= SEGMENTS; s++) {
          const theta = (s / SEGMENTS) * Math.PI * 2 + twist;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const rx =
            Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.72) * ringRadiusX;
          const ry =
            Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.72) * ringRadiusY;

          const basePt = project(rx, ry, z, focal, ringCx, ringCy);
          const warped = warpCurvePoint(basePt.x, basePt.y, depthBendFactor, parity);
          if (warped.prox > maxRingProx) maxRingProx = warped.prox;

          if (
            s % 21 === 0 &&
            warped.prox > 0.15 &&
            warped.x >= 0 &&
            warped.x <= width &&
            warped.y >= 0 &&
            warped.y <= height
          ) {
            ringAnchors.push({
              x: warped.x,
              y: warped.y,
              toneIdx: idx,
              prox: warped.prox,
            });
          }

          if (s === 0) ctx.moveTo(warped.x, warped.y);
          else ctx.lineTo(warped.x, warped.y);
        }
        ctx.closePath();

        alpha *= 1 + maxRingProx * 0.85 * magneticField;
        const strokeWidth =
          Math.max(0.7, Math.min(1.6, 1.55 / Math.sqrt(z))) *
          (1 + maxRingProx * 0.35 * magneticField);

        if (idx % 3 === 0) {
          ctx.strokeStyle = isDark
            ? `rgba(216, 182, 106, ${Math.min(0.68, alpha * 1.05)})`
            : `rgba(176, 137, 56, ${Math.min(0.65, alpha * 1.1)})`;
        } else if (idx % 2 === 0) {
          ctx.strokeStyle = isDark
            ? `rgba(104, 158, 147, ${Math.min(0.65, alpha)})`
            : `rgba(86, 135, 125, ${Math.min(0.62, alpha * 1.1)})`;
        } else {
          ctx.strokeStyle = isDark
            ? `rgba(152, 162, 159, ${Math.min(0.5, alpha * 0.75)})`
            : `rgba(102, 113, 111, ${Math.min(0.45, alpha * 0.7)})`;
        }
        ctx.lineWidth = strokeWidth;
        ctx.stroke();
      }

      // 2. Existing Perspective Connecting Lines flexing & shifting continuously in 3D
      if (!isMobile) {
        for (let strand = 0; strand < 2; strand++) {
          const side = strand === 0 ? -1 : 1;
          ctx.beginPath();
          const steps = 48;
          let maxStrandProx = 0;
          for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const z = 1.0 + t * 8.2;
            const x = side * (1.7 - t * 0.85) + Math.sin(t * 3 + time * 0.25) * 0.08;
            const y = (strand === 0 ? 0.42 : -0.42) * (1 - t * 0.45);
            const pShift = 1.35 - (z / DEPTH_MAX) * 1.45;
            const scx = width * 0.5 + smoothNormX * 72 * pShift * magneticField;
            const scy = height * 0.48 + smoothNormY * 48 * pShift * magneticField;
            const p = project(x, y, z, focal, scx, scy);
            const strandDepth = Math.max(0.45, Math.min(1.25, 2.3 / Math.sqrt(z)));
            const warped = warpCurvePoint(p.x, p.y, strandDepth, side);
            if (warped.prox > maxStrandProx) maxStrandProx = warped.prox;
            if (k === 0) ctx.moveTo(warped.x, warped.y);
            else ctx.lineTo(warped.x, warped.y);
          }
          const strandAlpha =
            (isDark ? 0.16 : 0.18) * (1 + maxStrandProx * 1.15 * magneticField);
          ctx.strokeStyle = isDark
            ? `rgba(104, 158, 147, ${Math.min(0.45, strandAlpha)})`
            : `rgba(86, 135, 125, ${Math.min(0.42, strandAlpha)})`;
          ctx.lineWidth = 1 + maxStrandProx * 0.5 * magneticField;
          ctx.stroke();
        }
      }

      // 3. Existing 30 Coordinate Motes with continuous spring-vortex orbital physics
      projectedParticles.length = 0;
      const springStiffness = 5.5;
      const springDamping = Math.exp(-3.2 * dt);
      const orbitBeltRadius = Math.max(330, Math.min(width, height) * 0.54);

      for (const pt of particles) {
        if (!reducedMotion) {
          pt.z -= dt * pt.speed * warpFactor;
          if (pt.z < 1.2) pt.z = DEPTH_MAX;
        }
        const driftX = pt.x + Math.sin(time * 0.4 + pt.z) * 0.04;
        const driftY = pt.y + Math.cos(time * 0.35 + pt.x * 2) * 0.03;
        const home = project(driftX, driftY, pt.z, focal, cx, cy);

        const curX = home.x + pt.ox;
        const curY = home.y + pt.oy;
        let prox = 0;

        if (interactiveAllowed && hasPointerSample && magneticField > 0.002) {
          const dx = curX - magnetX;
          const dy = curY - magnetY;
          const dist = Math.hypot(dx, dy);

          // Broad hero-wide subtle gravitational response + strong orbital belt vortex near cursor
          if (dist < orbitBeltRadius * 1.6) {
            const wBroad =
              0.5 * (1 + Math.cos((Math.PI * Math.min(dist, orbitBeltRadius * 1.6)) / (orbitBeltRadius * 1.6)));
            const wCore =
              dist < orbitBeltRadius
                ? 0.5 * (1 + Math.cos((Math.PI * dist) / orbitBeltRadius))
                : 0;
            prox = Math.max(wCore, wBroad * 0.45);

            const safeDist = Math.max(12, dist);
            const ux = dist > 0.5 ? dx / safeDist : Math.cos(pt.x * 3);
            const uy = dist > 0.5 ? dy / safeDist : Math.sin(pt.y * 3);
            const depthBoost = Math.max(0.65, Math.min(1.5, 2.9 / Math.max(1.5, pt.z)));

            // Inner lens parting (< 115px) + outer orbital capture (115..orbitBeltRadius) so particles
            // visibly flow, gather, and orbit in a gravitational ring around the cursor
            const beltRadius = 115;
            let radialForce = 0;
            if (dist < beltRadius) {
              radialForce = (1 - dist / beltRadius) * 1650;
            } else if (dist < orbitBeltRadius) {
              radialForce = -wCore * 960;
            } else {
              radialForce = -wBroad * 340;
            }

            // Continuous tangential vortex force creating unmistakable swirl & orbit around cursor
            const cross = dx * pointerVelY - dy * pointerVelX;
            const swirlDir = Math.abs(cross) > 35 ? Math.sign(cross) : pt.swirlSign;
            const vortexForce =
              (980 + motionEnergy * 680) * swirlDir * Math.max(wCore, wBroad * 0.4);

            // Cursor velocity carry wake
            const wakeForceX = pointerVelX * 1.15 * Math.max(wCore, wBroad * 0.3);
            const wakeForceY = pointerVelY * 1.15 * Math.max(wCore, wBroad * 0.3);

            const totalFx =
              (ux * radialForce + -uy * vortexForce + wakeForceX) *
              magneticField *
              depthBoost;
            const totalFy =
              (uy * radialForce + ux * vortexForce + wakeForceY) *
              magneticField *
              depthBoost;

            pt.vx += totalFx * dt;
            pt.vy += totalFy * dt;
          }
        }

        if (interactiveAllowed) {
          // Hooke spring pulls every particle back to its original home position when cursor stops
          pt.vx += -springStiffness * pt.ox * dt;
          pt.vy += -springStiffness * pt.oy * dt;
          pt.vx *= springDamping;
          pt.vy *= springDamping;
          pt.ox += pt.vx * dt;
          pt.oy += pt.vy * dt;

          // Keep offsets graceful within hero bounds
          const offsetMag = Math.hypot(pt.ox, pt.oy);
          if (offsetMag > 180) {
            const clampScale = 180 / offsetMag;
            pt.ox *= clampScale;
            pt.oy *= clampScale;
          }

          if (
            magneticField === 0 &&
            Math.abs(pt.ox) < 0.05 &&
            Math.abs(pt.oy) < 0.05 &&
            Math.abs(pt.vx) < 0.05 &&
            Math.abs(pt.vy) < 0.05
          ) {
            pt.ox = 0;
            pt.oy = 0;
            pt.vx = 0;
            pt.vy = 0;
          }
        } else {
          pt.ox = 0;
          pt.oy = 0;
          pt.vx = 0;
          pt.vy = 0;
        }

        const drawX = home.x + pt.ox;
        const drawY = home.y + pt.oy;

        if (
          drawX < -28 ||
          drawX > width + 28 ||
          drawY < -28 ||
          drawY > height + 28
        ) {
          continue;
        }

        projectedParticles.push({
          x: drawX,
          y: drawY,
          z: pt.z,
          tone: pt.tone,
          prox,
        });

        const baseAlpha = Math.max(0.11, Math.min(0.45, (1 - pt.z / DEPTH_MAX) * 0.56));
        const depthAlpha = Math.min(0.82, baseAlpha * (1 + prox * 0.95 * magneticField));
        const r =
          Math.max(0.95, pt.size * Math.min(1.65, 2.2 / Math.sqrt(pt.z))) *
          (1 + prox * 0.35 * magneticField);

        let fillColor: string;
        if (pt.tone === "brass") {
          fillColor = isDark
            ? `rgba(216, 182, 106, ${depthAlpha})`
            : `rgba(176, 137, 56, ${depthAlpha})`;
        } else if (pt.tone === "teal") {
          fillColor = isDark
            ? `rgba(104, 158, 147, ${depthAlpha})`
            : `rgba(86, 135, 125, ${depthAlpha})`;
        } else {
          fillColor = isDark
            ? `rgba(243, 240, 231, ${depthAlpha * 0.7})`
            : `rgba(32, 42, 50, ${depthAlpha * 0.65})`;
        }

        const speedPx = Math.hypot(pt.vx, pt.vy);
        if (interactiveAllowed && speedPx > 14 && (prox > 0.08 || magneticField > 0.1)) {
          // Subtle directional pill/capsule elongation along flow trajectory (matches Antigravity motion)
          const angle = Math.atan2(pt.vy, pt.vx);
          const streak = clamp(speedPx * 0.032, 0, 11) * Math.max(magneticField, 0.35);
          ctx.save();
          ctx.translate(drawX, drawY);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(-streak * 0.5, 0);
          ctx.lineTo(streak * 0.5, 0);
          ctx.strokeStyle = fillColor;
          ctx.lineWidth = r * 1.9;
          ctx.lineCap = "round";
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(drawX, drawY, r, 0, Math.PI * 2);
          ctx.fillStyle = fillColor;
          ctx.fill();
        }
      }

      // 4. Cursor-reactive 3D geometric connecting lines between orbiting particles & nearby deformed rings
      if (interactiveAllowed && magneticField > 0.03 && projectedParticles.length > 0) {
        const linkMaxDist = 280;
        ctx.lineWidth = 0.85;
        for (let i = 0; i < projectedParticles.length; i++) {
          const a = projectedParticles[i];
          if (a.prox <= 0.06) continue;

          // Particle-to-particle magnetic tethers
          let linked = 0;
          for (let j = i + 1; j < projectedParticles.length && linked < 3; j++) {
            const b = projectedParticles[j];
            if (b.prox <= 0.05) continue;
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d > 10 && d < linkMaxDist) {
              const pairProx = Math.min(a.prox, b.prox);
              const lineAlpha =
                0.26 * magneticField * pairProx * (1 - d / linkMaxDist);
              if (lineAlpha <= 0.008) continue;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              if (a.tone === "brass" || b.tone === "brass") {
                ctx.strokeStyle = isDark
                  ? `rgba(216, 182, 106, ${lineAlpha})`
                  : `rgba(176, 137, 56, ${lineAlpha})`;
              } else {
                ctx.strokeStyle = isDark
                  ? `rgba(104, 158, 147, ${lineAlpha})`
                  : `rgba(86, 135, 125, ${lineAlpha})`;
              }
              ctx.stroke();
              linked += 1;
            }
          }

          // Connect activated particle gently to closest flexed ring anchor to accentuate 3D curve bend
          let bestAnchor: (typeof ringAnchors)[number] | null = null;
          let bestDist = 210;
          for (const anc of ringAnchors) {
            const d = Math.hypot(a.x - anc.x, a.y - anc.y);
            if (d > 12 && d < bestDist) {
              bestDist = d;
              bestAnchor = anc;
            }
          }
          if (bestAnchor) {
            const anchorAlpha =
              0.2 * magneticField * Math.min(a.prox, bestAnchor.prox) * (1 - bestDist / 210);
            if (anchorAlpha > 0.008) {
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(bestAnchor.x, bestAnchor.y);
              ctx.strokeStyle = isDark
                ? `rgba(104, 158, 147, ${anchorAlpha})`
                : `rgba(86, 135, 125, ${anchorAlpha})`;
              ctx.stroke();
            }
          }
        }
      }

      if ((!reducedMotion || isEntering) && isInViewport && !document.hidden) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const startLoop = () => {
      if (rafId === 0 && isInViewport && !document.hidden && (!reducedMotion || enteringRef.current)) {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const handleMotionChange = () => {
      reducedMotion = motionQuery.matches;
      if (reducedMotion) {
        resetPointerActivity();
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(drawFrame);
      } else {
        startLoop();
      }
    };
    motionQuery.addEventListener("change", handleMotionChange);

    const handleCoarseChange = () => {
      isCoarsePointer = coarseQuery.matches;
      if (isCoarsePointer) resetPointerActivity();
    };
    coarseQuery.addEventListener("change", handleCoarseChange);

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startLoop();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isInViewport = entry ? entry.isIntersecting : true;
          if (isInViewport) {
            startLoop();
          } else if (rafId !== 0 && !enteringRef.current) {
            window.cancelAnimationFrame(rafId);
            rafId = 0;
          }
        },
        { threshold: 0.01 }
      );
      observer.observe(canvas);
    }

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("blur", resetPointerActivity);
      document.documentElement.removeEventListener("mouseleave", resetPointerActivity);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      motionQuery.removeEventListener("change", handleMotionChange);
      coarseQuery.removeEventListener("change", handleCoarseChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={1440}
      height={900}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 block h-full w-full"
    />
  );
}
