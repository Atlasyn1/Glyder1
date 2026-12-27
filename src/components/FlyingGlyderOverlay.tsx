import { useEffect, useRef, useState } from 'react';

interface FlyingGlyderOverlayProps {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  logoSrc: string;
}

interface TrailPoint {
  x: number;
  y: number;
  id: number;
  size: number;
}

function getFlightPoint(p: number, w: number, h: number): { x: number; y: number } {
  // Graceful sweeping S-curve glide across the viewport from top-right to bottom-left & back
  const marginX = Math.max(48, Math.min(110, w * 0.08));
  const usableW = Math.max(200, w - marginX * 2);

  // Two-and-a-half graceful horizontal sweeps as the user scrolls from 0% to 100%
  const xWave = 0.5 + 0.46 * Math.sin(p * Math.PI * 3.1 + 0.45);
  const x = marginX + xWave * usableW;

  // Smooth vertical glide with playful wave crests so it swoops across every section
  const baseY = 0.16 + p * 0.64;
  const swoopY = 0.075 * Math.sin(p * Math.PI * 5.0 - 0.3);
  const y = Math.max(84, Math.min(h - 90, (baseY + swoopY) * h));

  return { x, y };
}

export function FlyingGlyderOverlay({ scrollRef, logoSrc }: FlyingGlyderOverlayProps) {
  const [viewport, setViewport] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  });
  const [progress, setProgress] = useState(0);
  const [glide, setGlide] = useState({ x: 0, y: 120, angle: 0, facing: 1, speed: 0 });
  const [trail, setTrail] = useState<TrailPoint[]>([]);

  const targetProgressRef = useRef(0);
  const currentProgressRef = useRef(0);
  const prevPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastTrailTimeRef = useRef(0);
  const trailIdRef = useRef(1);

  useEffect(() => {
    const updateSize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const max = Math.max(1, el.scrollHeight - el.clientHeight);
      targetProgressRef.current = Math.max(0, Math.min(1, el.scrollTop / max));
    };
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [scrollRef]);

  useEffect(() => {
    let rafId = 0;

    const tick = (now: number) => {
      // Silky damped lerp so the glider swoops smoothly even after quick scroll flicks
      const cur = currentProgressRef.current;
      const tgt = targetProgressRef.current;
      const next = cur + (tgt - cur) * 0.085;
      currentProgressRef.current = Math.abs(tgt - next) < 0.00015 ? tgt : next;

      const p = currentProgressRef.current;
      const pos = getFlightPoint(p, viewport.w, viewport.h);
      const prev = prevPosRef.current || pos;
      const dx = pos.x - prev.x;
      const dy = pos.y - prev.y;
      const speed = Math.hypot(dx, dy);

      // Compute natural banking angle along flight curve
      const ahead = getFlightPoint(Math.min(1, p + 0.012), viewport.w, viewport.h);
      const dirX = ahead.x - pos.x;
      const dirY = ahead.y - pos.y;
      const facing = dirX >= -0.2 ? 1 : -1;
      const rawTilt = (Math.atan2(dirY, Math.abs(dirX) + 8) * 180) / Math.PI;
      const clampedAngle = Math.max(-24, Math.min(24, rawTilt * (facing === 1 ? 1 : -1)));

      prevPosRef.current = pos;

      setProgress(p);
      setGlide({
        x: pos.x,
        y: pos.y,
        angle: clampedAngle,
        facing,
        speed,
      });

      // Spawn soft wind-sparkle dots along the path while gliding
      if (speed > 0.35 && now - lastTrailTimeRef.current > 45) {
        lastTrailTimeRef.current = now;
        const id = trailIdRef.current++;
        setTrail((prevTrail) => [
          ...prevTrail.slice(-22),
          {
            x: pos.x + (Math.random() - 0.5) * 14,
            y: pos.y + (Math.random() - 0.5) * 14,
            id,
            size: 3 + Math.random() * 4.5,
          },
        ]);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [viewport.w, viewport.h]);

  // Build smooth SVG wind ribbon behind the glider (last segment of flight path)
  const ribbonPoints: string[] = [];
  const steps = 28;
  const tailLength = 0.14;
  for (let i = 0; i <= steps; i++) {
    const sampleP = Math.max(0, progress - tailLength + (tailLength * i) / steps);
    const pt = getFlightPoint(sampleP, viewport.w, viewport.h);
    ribbonPoints.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
  }
  const ribbonPath = ribbonPoints.length > 1 ? `M ${ribbonPoints.join(' L ')}` : '';
  const gliderSize = viewport.w < 640 ? 48 : 68;
  const scaleBoost = 1 + Math.min(0.22, glide.speed * 0.012);

  return (
    <div
      aria-hidden="true"
      className="glyder-flying-overlay pointer-events-none fixed inset-0 z-20 overflow-hidden"
    >
      {/* Razor-thin scroll progress glide bar at very top */}
      <div className="fixed top-0 left-0 right-0 h-[2.5px] z-40 bg-transparent">
        <div
          className="h-full bg-gradient-to-r from-[#0f766e] via-[#14b8a6] to-[#5eead4] shadow-[0_0_10px_rgba(20,184,166,0.75)] transition-none"
          style={{ width: `${(progress * 100).toFixed(2)}%` }}
        />
      </div>

      {/* Luminous wind stream SVG ribbon tracing the glider's path */}
      <svg
        width={viewport.w}
        height={viewport.h}
        className="absolute inset-0 w-full h-full"
      >
        <defs>
          <linearGradient id="glyderWindTrail" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#14b8a6" stopOpacity="0" />
            <stop offset="55%" stopColor="#14b8a6" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.62" />
          </linearGradient>
        </defs>
        {ribbonPath && (
          <>
            <path
              d={ribbonPath}
              fill="none"
              stroke="url(#glyderWindTrail)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray="10 8"
            />
            <path
              d={ribbonPath}
              fill="none"
              stroke="#2dd4bf"
              strokeOpacity="0.16"
              strokeWidth={10}
              strokeLinecap="round"
            />
          </>
        )}
      </svg>

      {/* Fading wind motes / sparkles spawned behind the flying glider */}
      {trail.map((pt) => (
        <span
          key={pt.id}
          className="absolute rounded-full bg-[#2dd4bf] dark:bg-[#5eead4]"
          style={{
            left: pt.x - pt.size / 2,
            top: pt.y - pt.size / 2,
            width: pt.size,
            height: pt.size,
            boxShadow: '0 0 8px rgba(45,212,191,0.75)',
            animation: 'glyder-sparkle 0.9s ease-out forwards',
          }}
        />
      ))}

      {/* The Hero Flying Glyder Logo */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: gliderSize,
          height: gliderSize,
          transform: `translate3d(${(glide.x - gliderSize / 2).toFixed(1)}px, ${(glide.y - gliderSize / 2).toFixed(1)}px, 0) scale(${scaleBoost.toFixed(3)})`,
          willChange: 'transform',
        }}
      >
        <div
          className="relative w-full h-full flex items-center justify-center"
          style={{
            transform: `rotate(${glide.angle.toFixed(1)}deg) scaleX(${glide.facing})`,
            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Soft glowing glide halo */}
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
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain drop-shadow-[0_10px_18px_rgba(15,118,110,0.42)] dark:drop-shadow-[0_10px_22px_rgba(45,212,191,0.5)]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
