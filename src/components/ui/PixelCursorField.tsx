import { useEffect, useRef } from 'react';

interface FieldNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
}

interface TrailPixel {
  x: number;
  y: number;
  life: number;
  color: string;
  size: number;
}

const GRID_STEP = 24;
const CURSOR_LINK_RADIUS = 175;
const NODE_LINK_RADIUS = 150;

/**
 * Renders a lightweight full-screen interactive pixel-network hover effect:
 * illuminates the background 24px pixel grid around the cursor, links nearby
 * drifting network nodes to the cursor, and leaves a restrained pixel trail.
 */
export function PixelCursorField() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let seededWidth = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const pointer = {
      x: -9999,
      y: -9999,
      targetX: -9999,
      targetY: -9999,
      active: false,
      intensity: 0,
    };

    const nodes: FieldNode[] = [];
    const trail: TrailPixel[] = [];
    let lastTrailAt = 0;
    let rafId = 0;

    const seedNodes = () => {
      seededWidth = width;
      nodes.length = 0;
      const count = Math.max(18, Math.min(42, Math.floor((width * height) / 36000)));
      for (let i = 0; i < count; i++) {
        const isPink = i % 3 === 1;
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.24,
          vy: (Math.random() - 0.5) * 0.24,
          color: isPink ? '#ff4fa3' : i % 5 === 0 ? '#38bdf8' : '#34f59a',
          size: i % 4 === 0 ? 5 : 4,
        });
      }
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (nodes.length === 0 || Math.abs(width - seededWidth) > 100) {
        seedNodes();
      } else {
        for (const n of nodes) {
          n.x = Math.min(width - 4, Math.max(4, n.x));
          n.y = Math.min(height - 4, Math.max(4, n.y));
        }
      }
    };

    const scheduleFrame = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(render);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      if (!pointer.active) {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        pointer.active = true;
      }

      if (prefersReducedMotion) {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        pointer.intensity = 1;
        drawFrame(performance.now());
        return;
      }

      const now = performance.now();
      if (now - lastTrailAt > 28) {
        lastTrailAt = now;
        const snappedX = Math.round(e.clientX / 6) * 6;
        const snappedY = Math.round(e.clientY / 6) * 6;
        trail.push({
          x: snappedX + (Math.random() - 0.5) * 10,
          y: snappedY + (Math.random() - 0.5) * 10,
          life: 1,
          color: trail.length % 2 === 0 ? '#34f59a' : '#ff4fa3',
          size: trail.length % 3 === 0 ? 5 : 4,
        });
        if (trail.length > 26) {
          trail.shift();
        }
      }
      scheduleFrame();
    };

    const onPointerLeave = () => {
      pointer.active = false;
      if (prefersReducedMotion) {
        pointer.intensity = 0;
        drawFrame(performance.now());
      } else {
        scheduleFrame();
      }
    };

    const drawFrame = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      // Smooth cursor interpolation & hover visibility fade
      if (pointer.active) {
        pointer.x += (pointer.targetX - pointer.x) * 0.28;
        pointer.y += (pointer.targetY - pointer.y) * 0.28;
        pointer.intensity = Math.min(1, pointer.intensity + 0.09);
      } else {
        pointer.intensity = Math.max(0, pointer.intensity - 0.06);
      }

      // 1. Soft radial cyber spotlight + snapped 24px pixel grid highlights near cursor
      if (pointer.intensity > 0.01) {
        const glow = ctx.createRadialGradient(
          pointer.x,
          pointer.y,
          0,
          pointer.x,
          pointer.y,
          210
        );
        glow.addColorStop(0, `rgba(52, 245, 154, ${0.12 * pointer.intensity})`);
        glow.addColorStop(0.55, `rgba(255, 79, 163, ${0.06 * pointer.intensity})`);
        glow.addColorStop(1, 'rgba(6, 7, 13, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(
          pointer.x - 220,
          pointer.y - 220,
          440,
          440
        );

        const minGx = Math.floor((pointer.x - 144) / GRID_STEP) * GRID_STEP;
        const maxGx = Math.ceil((pointer.x + 144) / GRID_STEP) * GRID_STEP;
        const minGy = Math.floor((pointer.y - 144) / GRID_STEP) * GRID_STEP;
        const maxGy = Math.ceil((pointer.y + 144) / GRID_STEP) * GRID_STEP;

        for (let gx = minGx; gx <= maxGx; gx += GRID_STEP) {
          for (let gy = minGy; gy <= maxGy; gy += GRID_STEP) {
            const cx = gx + GRID_STEP * 0.5;
            const cy = gy + GRID_STEP * 0.5;
            const dist = Math.hypot(cx - pointer.x, cy - pointer.y);
            if (dist > 140) continue;
            const falloff = (1 - dist / 140) * pointer.intensity;
            const isPinkCell = ((gx + gy) / GRID_STEP) % 3 === 0;
            ctx.strokeStyle = isPinkCell
              ? `rgba(255, 79, 163, ${0.28 * falloff})`
              : `rgba(52, 245, 154, ${0.28 * falloff})`;
            ctx.lineWidth = 1;
            ctx.strokeRect(gx + 0.5, gy + 0.5, GRID_STEP - 1, GRID_STEP - 1);

            if (falloff > 0.45) {
              ctx.fillStyle = isPinkCell
                ? `rgba(255, 79, 163, ${0.08 * falloff})`
                : `rgba(52, 245, 154, ${0.08 * falloff})`;
              ctx.fillRect(gx + 2, gy + 2, GRID_STEP - 4, GRID_STEP - 4);
            }
          }
        }
      }

      // 2. Drift floating pixel nodes & draw subtle ambient mesh
      for (const n of nodes) {
        if (!prefersReducedMotion) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < 0 || n.x > width) n.vx *= -1;
          if (n.y < 0 || n.y > height) n.vy *= -1;
        }
      }

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > NODE_LINK_RADIUS) continue;

          const baseAlpha = (1 - d / NODE_LINK_RADIUS) * 0.14;
          let boost = 0;
          if (pointer.intensity > 0.01) {
            const midDist = Math.hypot(
              (a.x + b.x) * 0.5 - pointer.x,
              (a.y + b.y) * 0.5 - pointer.y
            );
            if (midDist < CURSOR_LINK_RADIUS) {
              boost = (1 - midDist / CURSOR_LINK_RADIUS) * 0.28 * pointer.intensity;
            }
          }

          ctx.strokeStyle =
            boost > 0.05
              ? `rgba(52, 245, 154, ${baseAlpha + boost})`
              : `rgba(148, 163, 184, ${baseAlpha})`;
          ctx.lineWidth = boost > 0.08 ? 1.25 : 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // 3. Connect cursor probe to nearby nodes + animate tiny pixel packets along links
      for (const n of nodes) {
        let nearFactor = 0;
        if (pointer.intensity > 0.01) {
          const d = Math.hypot(n.x - pointer.x, n.y - pointer.y);
          if (d < CURSOR_LINK_RADIUS) {
            nearFactor = (1 - d / CURSOR_LINK_RADIUS) * pointer.intensity;

            ctx.save();
            ctx.strokeStyle =
              n.color === '#ff4fa3'
                ? `rgba(255, 79, 163, ${0.55 * nearFactor})`
                : `rgba(52, 245, 154, ${0.55 * nearFactor})`;
            ctx.lineWidth = 1.25;
            ctx.setLineDash([4, 4]);
            ctx.lineDashOffset = -(now * 0.03);
            ctx.beginPath();
            ctx.moveTo(pointer.x, pointer.y);
            ctx.lineTo(n.x, n.y);
            ctx.stroke();
            ctx.restore();

            // Traveling pixel packet from cursor probe toward illuminated node
            if (!prefersReducedMotion && nearFactor > 0.25) {
              const t = ((now * 0.0014 + n.x * 0.01) % 1);
              const px = pointer.x + (n.x - pointer.x) * t;
              const py = pointer.y + (n.y - pointer.y) * t;
              ctx.fillStyle = n.color;
              ctx.fillRect(px - 2, py - 2, 4, 4);
            }
          }
        }

        // Draw crisp pixel server dot
        ctx.globalAlpha = 0.28 + nearFactor * 0.72;
        ctx.fillStyle = n.color;
        const drawSize = n.size + (nearFactor > 0.3 ? 2 : 0);
        ctx.fillRect(
          Math.round(n.x - drawSize / 2),
          Math.round(n.y - drawSize / 2),
          drawSize,
          drawSize
        );
        if (nearFactor > 0.35) {
          ctx.strokeStyle = n.color;
          ctx.lineWidth = 1;
          ctx.strokeRect(
            Math.round(n.x - drawSize / 2 - 3),
            Math.round(n.y - drawSize / 2 - 3),
            drawSize + 6,
            drawSize + 6
          );
        }
        ctx.globalAlpha = 1;
      }

      // 4. Fading pixel spark trail & crisp pixel cursor beacon
      for (let i = trail.length - 1; i >= 0; i--) {
        const p = trail[i];
        p.life -= 0.045;
        if (p.life <= 0) {
          trail.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = p.life * 0.65;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        ctx.globalAlpha = 1;
      }

      if (pointer.intensity > 0.05) {
        ctx.save();
        ctx.globalAlpha = pointer.intensity * 0.85;
        ctx.strokeStyle = '#34f59a';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(
          Math.round(pointer.x - 8),
          Math.round(pointer.y - 8),
          16,
          16
        );
        ctx.fillStyle = '#ff4fa3';
        ctx.fillRect(Math.round(pointer.x - 2), Math.round(pointer.y - 2), 4, 4);
        ctx.restore();
      }
    };

    function render(now: number) {
      rafId = 0;
      drawFrame(now);
      // Gate rAF cleanly when pointer is inactive and trail has finished fading
      if (
        !prefersReducedMotion &&
        (pointer.active || pointer.intensity > 0.01 || trail.length > 0)
      ) {
        scheduleFrame();
      }
    }

    const onResize = () => {
      resize();
      drawFrame(performance.now());
    };

    resize();
    drawFrame(performance.now());

    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
