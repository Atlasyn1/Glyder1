import { useEffect, useRef } from 'react';

interface FlyingGlyderOverlayProps {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  logoSrc: string;
  enabled?: boolean;
}

function getFlightPoint(p: number, w: number, h: number): { x: number; y: number } {
  const marginX = Math.max(48, Math.min(110, w * 0.08));
  const usableW = Math.max(200, w - marginX * 2);

  // Sweeping S-curve glide across the viewport as the user scrolls from 0% to 100%
  const xWave = 0.5 + 0.46 * Math.sin(p * Math.PI * 3.1 + 0.45);
  const x = marginX + xWave * usableW;

  const baseY = 0.16 + p * 0.64;
  const swoopY = 0.075 * Math.sin(p * Math.PI * 5.0 - 0.3);
  const y = Math.max(84, Math.min(h - 90, (baseY + swoopY) * h));

  return { x, y };
}

/**
 * Zero-React-re-render, GPU-composited scroll flight controller.
 * All per-frame updates mutate DOM refs directly inside requestAnimationFrame
 * and pause automatically when idle for silky 60-120fps scrolling.
 */
export function FlyingGlyderOverlay({
  scrollRef,
  logoSrc,
  enabled = true,
}: FlyingGlyderOverlayProps) {
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const gliderOuterRef = useRef<HTMLDivElement | null>(null);
  const gliderInnerRef = useRef<HTMLDivElement | null>(null);
  const trailPathRef = useRef<SVGPathElement | null>(null);
  const trailGlowRef = useRef<SVGPathElement | null>(null);
  const sparkleLayerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;

    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let currentP = 0;
    let targetP = 0;
    let prevX = 0;
    let prevY = 0;
    let rafId = 0;
    let lastSparkleAt = 0;

    const getScrollProgress = () => {
      const max = Math.max(1, scrollEl.scrollHeight - scrollEl.clientHeight);
      return Math.max(0, Math.min(1, scrollEl.scrollTop / max));
    };

    const spawnSparkle = (x: number, y: number) => {
      const layer = sparkleLayerRef.current;
      if (!layer || layer.childElementCount > 18) return;
      const size = 3 + Math.random() * 4;
      const dot = document.createElement('span');
      dot.style.position = 'absolute';
      dot.style.left = `${(x + (Math.random() - 0.5) * 14 - size / 2).toFixed(1)}px`;
      dot.style.top = `${(y + (Math.random() - 0.5) * 14 - size / 2).toFixed(1)}px`;
      dot.style.width = `${size.toFixed(1)}px`;
      dot.style.height = `${size.toFixed(1)}px`;
      dot.style.borderRadius = '9999px';
      dot.style.backgroundColor = '#2dd4bf';
      dot.style.animation = 'glyder-sparkle 0.85s ease-out forwards';
      dot.style.willChange = 'transform, opacity';
      dot.addEventListener('animationend', () => dot.remove(), { once: true });
      layer.appendChild(dot);
    };

    const applyFrame = (p: number, now: number, force = false) => {
      // GPU-composited progress bar via scaleX (zero layout reflow!)
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }

      if (!enabled) return;

      const gliderSize = vw < 640 ? 48 : 68;
      const pos = getFlightPoint(p, vw, vh);
      const speed = force ? 0 : Math.hypot(pos.x - prevX, pos.y - prevY);
      prevX = pos.x;
      prevY = pos.y;

      const ahead = getFlightPoint(Math.min(1, p + 0.012), vw, vh);
      const dirX = ahead.x - pos.x;
      const dirY = ahead.y - pos.y;
      const facing = dirX >= -0.2 ? 1 : -1;
      const rawTilt = (Math.atan2(dirY, Math.abs(dirX) + 8) * 180) / Math.PI;
      const clampedAngle = Math.max(-24, Math.min(24, rawTilt * (facing === 1 ? 1 : -1)));
      const scaleBoost = 1 + Math.min(0.2, speed * 0.011);

      if (gliderOuterRef.current) {
        gliderOuterRef.current.style.width = `${gliderSize}px`;
        gliderOuterRef.current.style.height = `${gliderSize}px`;
        gliderOuterRef.current.style.transform = `translate3d(${(pos.x - gliderSize / 2).toFixed(1)}px, ${(pos.y - gliderSize / 2).toFixed(1)}px, 0) scale(${scaleBoost.toFixed(3)})`;
      }
      if (gliderInnerRef.current) {
        gliderInnerRef.current.style.transform = `rotate(${clampedAngle.toFixed(1)}deg) scaleX(${facing})`;
      }

      // Smooth wind-stream ribbon (only 16 samples = ultra-lightweight path)
      const tailLen = 0.14;
      const pts: string[] = [];
      for (let i = 0; i <= 16; i++) {
        const sp = Math.max(0, p - tailLen + (tailLen * i) / 16);
        const pt = getFlightPoint(sp, vw, vh);
        pts.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
      }
      const d = p > 0.004 ? `M ${pts.join(' L ')}` : '';
      if (trailPathRef.current) trailPathRef.current.setAttribute('d', d);
      if (trailGlowRef.current) trailGlowRef.current.setAttribute('d', d);

      if (speed > 0.45 && now - lastSparkleAt > 55) {
        lastSparkleAt = now;
        spawnSparkle(pos.x, pos.y);
      }
    };

    const tick = (now: number) => {
      const diff = targetP - currentP;
      if (Math.abs(diff) < 0.0002) {
        currentP = targetP;
        applyFrame(currentP, now);
        rafId = 0; // Stop loop cleanly when settled — zero idle CPU usage!
        return;
      }
      currentP += diff * 0.11;
      applyFrame(currentP, now);
      rafId = window.requestAnimationFrame(tick);
    };

    const schedule = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onScroll = () => {
      targetP = getScrollProgress();
      schedule();
    };

    const onResize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      targetP = getScrollProgress();
      applyFrame(currentP, performance.now(), true);
      schedule();
    };

    // Initial position paint
    targetP = getScrollProgress();
    currentP = targetP;
    applyFrame(currentP, performance.now(), true);

    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      scrollEl.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [scrollRef, enabled]);

  return (
    <div
      aria-hidden="true"
      className="glyder-flying-overlay pointer-events-none fixed inset-0 z-20 overflow-hidden"
      style={{ contain: 'layout style paint' }}
    >
      {/* Pure GPU-composited scroll progress bar */}
      <div className="fixed top-0 left-0 right-0 h-[2.5px] z-40 bg-transparent overflow-hidden">
        <div
          ref={progressBarRef}
          className="w-full h-full origin-left bg-gradient-to-r from-[#0f766e] via-[#14b8a6] to-[#5eead4]"
          style={{ transform: 'scaleX(0)', willChange: 'transform' }}
        />
      </div>

      {enabled && (
        <>
          <svg className="absolute inset-0 w-full h-full">
            <defs>
              <linearGradient id="glyderWindTrail" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#14b8a6" stopOpacity="0" />
                <stop offset="55%" stopColor="#14b8a6" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.62" />
              </linearGradient>
            </defs>
            <path
              ref={trailPathRef}
              fill="none"
              stroke="url(#glyderWindTrail)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray="10 8"
            />
            <path
              ref={trailGlowRef}
              fill="none"
              stroke="#2dd4bf"
              strokeOpacity="0.14"
              strokeWidth={9}
              strokeLinecap="round"
            />
          </svg>

          <div ref={sparkleLayerRef} className="absolute inset-0" />

          <div
            ref={gliderOuterRef}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 68,
              height: 68,
              willChange: 'transform',
            }}
          >
            <div
              ref={gliderInnerRef}
              className="relative w-full h-full flex items-center justify-center"
              style={{ willChange: 'transform' }}
            >
              <div
                className="glyder-aura absolute inset-[-10px] rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, rgba(20,184,166,0.38) 0%, rgba(45,212,191,0.14) 48%, transparent 72%)',
                }}
              />
              <div className="glyder-bob relative w-full h-full flex items-center justify-center">
                <img
                  src={logoSrc}
                  alt=""
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
