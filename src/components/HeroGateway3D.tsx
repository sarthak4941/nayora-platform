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
}

/**
 * Architectural 3D perspective pathway arches & milestone nodes canvas.
 * Adapts smoothly across Warm Ivory (#F3F0E7), Light Neutral, and Dark Graphite
 * themes with restrained drafting-line strokes (zero glowing neon circles or blobs).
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
    let reducedMotion = motionQuery.matches;
    const handleMotionChange = () => {
      reducedMotion = motionQuery.matches;
    };
    motionQuery.addEventListener("change", handleMotionChange);

    let width = 0;
    let height = 0;
    let dpr = 1;
    let isMobile = false;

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

    let targetMouseX = 0;
    let targetMouseY = 0;
    let currentMouseX = 0;
    let currentMouseY = 0;

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion || isMobile) return;
      targetMouseX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      targetMouseY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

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
          z: 1.0 + ((i * 7) % 85) / 10,
          speed: 0.34 + (i % 4) * 0.1,
          size: 1.1 + (i % 3) * 0.45,
          tone: tones[i % tones.length],
        };
      }
    );

    let warpFactor = 1;
    let time = 0;
    let lastTs = performance.now();
    let rafId = 0;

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

    const SEGMENTS = 36;

    const drawFrame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const theme = document.documentElement.dataset.theme || "cream";
      const isDark = theme === "dark";

      const isEntering = enteringRef.current;
      const targetWarp = isEntering ? 14 : 1;
      warpFactor += (targetWarp - warpFactor) * (isEntering ? 0.14 : 0.08);

      if (!reducedMotion) {
        time += dt * (0.55 + warpFactor * 0.35);
      }

      currentMouseX += (targetMouseX - currentMouseX) * 0.055;
      currentMouseY += (targetMouseY - currentMouseY) * 0.055;

      const cx = width * 0.5 + currentMouseX * (isMobile ? 8 : 26);
      const cy = height * 0.48 + currentMouseY * (isMobile ? 6 : 18);
      const focal = Math.min(width, height) * 0.68;

      ctx.clearRect(0, 0, width, height);

      // Subtle architectural surface tint behind central search horizon (restrained, no glowing orb)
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

      // Draw receding 3D architectural pathway frames
      const ringAdvance = reducedMotion ? 0 : dt * 0.45 * warpFactor;
      const sortedRings = ringZ
        .map((z, idx) => {
          let nextZ = z - ringAdvance;
          if (nextZ < 0.55) nextZ += DEPTH_MAX;
          ringZ[idx] = nextZ;
          return { z: nextZ, idx };
        })
        .sort((a, b) => b.z - a.z);

      for (const { z, idx } of sortedRings) {
        const normDepth = 1 - z / DEPTH_MAX;
        const alphaBase =
          Math.max(0, Math.min(1, normDepth * 1.1)) * (z < 1.3 ? z / 1.3 : 1);
        const alpha = alphaBase * (isDark ? 0.24 : 0.22) * (isEntering ? 1.3 : 1);
        if (alpha <= 0.01) continue;

        const twist =
          Math.sin(time * 0.35 + z * 0.32) * 0.045 + currentMouseX * 0.03 * z;
        const ringRadiusX = 1.62;
        const ringRadiusY = 0.98;

        ctx.beginPath();
        for (let s = 0; s <= SEGMENTS; s++) {
          const theta = (s / SEGMENTS) * Math.PI * 2 + twist;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const rx =
            Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.72) * ringRadiusX;
          const ry =
            Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.72) * ringRadiusY;

          const p = project(rx, ry, z, focal, cx, cy);
          if (s === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();

        if (idx % 3 === 0) {
          ctx.strokeStyle = isDark
            ? `rgba(216, 182, 106, ${alpha * 1.05})`
            : `rgba(176, 137, 56, ${alpha * 1.1})`;
        } else if (idx % 2 === 0) {
          ctx.strokeStyle = isDark
            ? `rgba(104, 158, 147, ${alpha})`
            : `rgba(86, 135, 125, ${alpha * 1.1})`;
        } else {
          ctx.strokeStyle = isDark
            ? `rgba(152, 162, 159, ${alpha * 0.75})`
            : `rgba(102, 113, 111, ${alpha * 0.7})`;
        }
        ctx.lineWidth = Math.max(0.7, Math.min(1.6, 1.55 / Math.sqrt(z)));
        ctx.stroke();
      }

      // 2 Restrained connected pathway arcs along left & right perspective axes
      if (!isMobile) {
        for (let strand = 0; strand < 2; strand++) {
          const side = strand === 0 ? -1 : 1;
          ctx.beginPath();
          const steps = 22;
          for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const z = 1.0 + t * 8.2;
            const x = side * (1.7 - t * 0.85) + Math.sin(t * 3 + time * 0.25) * 0.08;
            const y = (strand === 0 ? 0.42 : -0.42) * (1 - t * 0.45);
            const p = project(x, y, z, focal, cx, cy);
            if (k === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.strokeStyle = isDark
            ? "rgba(104, 158, 147, 0.16)"
            : "rgba(86, 135, 125, 0.18)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Subtle architectural coordinate motes
      for (const pt of particles) {
        if (!reducedMotion) {
          pt.z -= dt * pt.speed * warpFactor;
          if (pt.z < 0.7) pt.z = DEPTH_MAX;
        }
        const driftX = pt.x + Math.sin(time * 0.4 + pt.z) * 0.04;
        const driftY = pt.y + Math.cos(time * 0.35 + pt.x * 2) * 0.03;
        const proj = project(driftX, driftY, pt.z, focal, cx, cy);
        if (
          proj.x < -16 ||
          proj.x > width + 16 ||
          proj.y < -16 ||
          proj.y > height + 16
        ) {
          continue;
        }
        const depthAlpha = Math.max(0.08, Math.min(0.45, (1 - pt.z / DEPTH_MAX) * 0.55));
        const r = Math.max(0.75, pt.size * Math.min(1.6, 1.7 / pt.z));

        ctx.beginPath();
        ctx.arc(proj.x, proj.y, r, 0, Math.PI * 2);
        if (pt.tone === "brass") {
          ctx.fillStyle = isDark
            ? `rgba(216, 182, 106, ${depthAlpha})`
            : `rgba(176, 137, 56, ${depthAlpha})`;
        } else if (pt.tone === "teal") {
          ctx.fillStyle = isDark
            ? `rgba(104, 158, 147, ${depthAlpha})`
            : `rgba(86, 135, 125, ${depthAlpha})`;
        } else {
          ctx.fillStyle = isDark
            ? `rgba(243, 240, 231, ${depthAlpha * 0.65})`
            : `rgba(32, 42, 50, ${depthAlpha * 0.6})`;
        }
        ctx.fill();
      }

      if (!reducedMotion || isEntering) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      motionQuery.removeEventListener("change", handleMotionChange);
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
