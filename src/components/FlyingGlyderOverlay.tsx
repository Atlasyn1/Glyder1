import { useEffect, useRef, useState } from 'react';

interface FlyingGlyderOverlayProps {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  startPerchRef: React.RefObject<HTMLDivElement | null>;
  endPerchRef: React.RefObject<HTMLDivElement | null>;
  logoSrc: string;
  enabled?: boolean;
  onPerchChange?: (state: 'start' | 'flying' | 'end') => void;
}

interface Point {
  x: number;
  y: number;
}

interface TrailPoint extends Point {
  id: number;
  size: number;
}

function getPagePoint(el: HTMLElement | null, container: HTMLElement): Point | null {
  if (!el) return null;
  const er = el.getBoundingClientRect();
  const cr = container.getBoundingClientRect();
  return {
    x: er.left - cr.left + container.scrollLeft + er.width / 2,
    y: er.top - cr.top + container.scrollTop + er.height / 2,
  };
}

/**
 * Bold, playful full-viewport glide from the top-right starting tree,
 * swooping freely left-right-left-right across every section of the site,
 * and landing softly on the bottom-left destination tree.
 */
function sampleFlightPagePoint(
  p: number,
  start: Point,
  end: Point,
  contentW: number,
): Point {
  const t = Math.max(0, Math.min(1, p));
  const baseX = start.x + (end.x - start.x) * t;
  const baseY = start.y + (end.y - start.y) * t;

  // Smooth fade-in/fade-out envelope ONLY at the very takeoff & landing (0..0.07 & 0.93..1)
  // so Glyder roams freely across the ENTIRE screen width everywhere in between!
  const env = Math.sin(t * Math.PI);
  const wideEnv = Math.pow(env, 0.55);

  // Full-width sweeps (left edge <-> right edge) across 3.5 graceful swoops
  const center = contentW * 0.5;
  const maxSweep = Math.max(140, contentW * 0.44);
  const roamX = center + Math.cos(t * Math.PI * 3.8 + 0.15) * maxSweep;

  // Blend smoothly from exact tree perch -> wide free-roaming flight -> exact bottom tree perch
  const x = baseX * (1 - wideEnv) + roamX * wideEnv;

  // Dynamic vertical air-currents so Glyder dances up and down while crossing each section
  const waveY =
    Math.sin(t * Math.PI * 6.2) * 85 * wideEnv +
    Math.cos(t * Math.PI * 3.4) * 35 * wideEnv;

  const clampedX = Math.max(44, Math.min(contentW - 44, x));
  return {
    x: clampedX,
    y: baseY + waveY,
  };
}

export function FlyingGlyderOverlay({
  scrollRef,
  startPerchRef,
  endPerchRef,
  logoSrc,
  enabled = true,
  onPerchChange,
}: FlyingGlyderOverlayProps) {
  const [viewportW, setViewportW] = useState<number>(
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const [progress, setProgress] = useState(0);
  const [flightState, setFlightState] = useState<{
    x: number;
    y: number;
    angle: number;
    facing: number;
    speed: number;
    mode: 'start' | 'flying' | 'end';
  }>({ x: 960, y: 200, angle: 0, facing: -1, speed: 0, mode: 'start' });
  const [ribbonPath, setRibbonPath] = useState('');
  const [guidePath, setGuidePath] = useState('');
  const [trail, setTrail] = useState<TrailPoint[]>([]);

  const targetProgressRef = useRef(0);
  const currentProgressRef = useRef(0);
  const prevScreenRef = useRef<Point | null>(null);
  const lastTrailTimeRef = useRef(0);
  const trailIdRef = useRef(1);
  const lastModeRef = useRef<'start' | 'flying' | 'end'>('start');

  // Measure actual tree perch positions in page coordinates
  const anchorsRef = useRef<{ start: Point; end: Point; contentW: number; contentH: number }>({
    start: { x: 1080, y: 260 },
    end: { x: 180, y: 2400 },
    contentW: 1280,
    contentH: 2700,
  });

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    const measure = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(container.scrollHeight, window.innerHeight);
      setViewportW(w);

      const s = getPagePoint(startPerchRef.current, container) || { x: w - 120, y: 260 };
      const e = getPagePoint(endPerchRef.current, container) || { x: 120, y: h - 220 };
      anchorsRef.current = { start: s, end: e, contentW: w, contentH: h };

      const max = Math.max(1, container.scrollHeight - container.clientHeight);
      targetProgressRef.current = Math.max(0, Math.min(1, container.scrollTop / max));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    if (container.firstElementChild) ro.observe(container.firstElementChild);
    window.addEventListener('resize', measure);
    container.addEventListener('scroll', measure, { passive: true });
    // Re-measure shortly after images/fonts settle
    const timer = window.setTimeout(measure, 350);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      container.removeEventListener('scroll', measure);
      window.clearTimeout(timer);
    };
  }, [scrollRef, startPerchRef, endPerchRef]);

  useEffect(() => {
    let rafId = 0;

    const tick = (now: number) => {
      const container = scrollRef.current;
      if (!container) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const cur = currentProgressRef.current;
      const tgt = targetProgressRef.current;
      const next = cur + (tgt - cur) * 0.08;
      currentProgressRef.current = Math.abs(tgt - next) < 0.0002 ? tgt : next;

      const p = currentProgressRef.current;
      const scrollTop = container.scrollTop;
      const { start, end, contentW } = anchorsRef.current;

      const pagePos = sampleFlightPagePoint(p, start, end, contentW);
      // Convert page position into fixed viewport coordinates
      const sx = pagePos.x;
      const sy = pagePos.y - scrollTop;

      const prev = prevScreenRef.current || { x: sx, y: sy };
      const speed = Math.hypot(sx - prev.x, sy - prev.y);
      prevScreenRef.current = { x: sx, y: sy };

      // Determine flight direction along the curve
      const aheadPage = sampleFlightPagePoint(Math.min(1, p + 0.015), start, end, contentW);
      const dirX = aheadPage.x - pagePos.x;
      const dirY = aheadPage.y - pagePos.y;
      const mode: 'start' | 'flying' | 'end' = p < 0.03 ? 'start' : p > 0.96 ? 'end' : 'flying';

      if (mode !== lastModeRef.current) {
        lastModeRef.current = mode;
        onPerchChange?.(mode);
      }

      // Face left on the top-right start tree, face the glide direction mid-air, face right on the bottom-left tree
      const facing = mode === 'start' ? -1 : mode === 'end' ? 1 : dirX >= -0.2 ? 1 : -1;
      const rawTilt =
        mode === 'flying'
          ? (Math.atan2(dirY, Math.abs(dirX) + 8) * 180) / Math.PI
          : 0;
      const clampedAngle = Math.max(-22, Math.min(22, rawTilt * (facing === 1 ? 1 : -1)));

      // Clamp gently within visible screen when scrolling fast mid-flight
      const viewH = container.clientHeight || window.innerHeight;
      const visY =
        mode === 'flying'
          ? Math.max(76, Math.min(viewH - 76, sy))
          : sy;

      setProgress(p);
      setFlightState({
        x: sx,
        y: visY,
        angle: clampedAngle,
        facing,
        speed,
        mode,
      });

      // Build glowing SVG trail ribbon behind the glider in viewport coordinates
      const tailLen = 0.16;
      const tailPts: string[] = [];
      for (let i = 0; i <= 24; i++) {
        const sp = Math.max(0, p - tailLen + (tailLen * i) / 24);
        const tp = sampleFlightPagePoint(sp, start, end, contentW);
        const ty = tp.y - scrollTop;
        tailPts.push(`${tp.x.toFixed(1)},${ty.toFixed(1)}`);
      }
      setRibbonPath(p > 0.008 ? `M ${tailPts.join(' L ')}` : '');

      // Build subtle full dotted flight preview curve from Start Tree -> End Tree
      const fullPts: string[] = [];
      for (let i = 0; i <= 48; i++) {
        const gp = sampleFlightPagePoint(i / 48, start, end, contentW);
        fullPts.push(`${gp.x.toFixed(1)},${(gp.y - scrollTop).toFixed(1)}`);
      }
      setGuidePath(`M ${fullPts.join(' L ')}`);

      // Emit drifting sparkles along the wind path while gliding
      if (mode === 'flying' && speed > 0.45 && now - lastTrailTimeRef.current > 48) {
        lastTrailTimeRef.current = now;
        const id = trailIdRef.current++;
        setTrail((prevTrail) => [
          ...prevTrail.slice(-20),
          {
            x: sx + (Math.random() - 0.5) * 14,
            y: visY + (Math.random() - 0.5) * 14,
            id,
            size: 3 + Math.random() * 4.5,
          },
        ]);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [scrollRef, onPerchChange]);

  const gliderSize = viewportW < 640 ? 52 : 76;
  const scaleBoost =
    flightState.mode === 'flying'
      ? 1 + Math.min(0.18, flightState.speed * 0.01)
      : 1.04;

  if (!enabled) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 right-0 h-[2.5px] z-40 bg-transparent"
      >
        <div
          className="h-full bg-gradient-to-r from-[#0f766e] via-[#14b8a6] to-[#5eead4]"
          style={{ width: `${(progress * 100).toFixed(2)}%` }}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="glyder-flying-overlay pointer-events-none fixed inset-0 z-20 overflow-hidden"
    >
      {/* Razor-thin scroll progress glide bar at very top */}
      <div className="fixed top-0 left-0 right-0 h-[2.5px] z-40 bg-transparent">
        <div
          className="h-full bg-gradient-to-r from-[#0f766e] via-[#14b8a6] to-[#5eead4] shadow-[0_0_10px_rgba(20,184,166,0.75)]"
          style={{ width: `${(progress * 100).toFixed(2)}%` }}
        />
      </div>

      {/* Subtle flight guide curve + luminous wind trail ribbon */}
      <svg className="absolute inset-0 w-full h-full">
        <defs>
          <linearGradient id="glyderWindTrail" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#14b8a6" stopOpacity="0" />
            <stop offset="50%" stopColor="#14b8a6" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.72" />
          </linearGradient>
        </defs>

        {guidePath && (
          <path
            d={guidePath}
            fill="none"
            stroke="#0f766e"
            strokeOpacity="0.16"
            strokeWidth={1.75}
            strokeDasharray="6 10"
            strokeLinecap="round"
          />
        )}

        {ribbonPath && (
          <>
            <path
              d={ribbonPath}
              fill="none"
              stroke="url(#glyderWindTrail)"
              strokeWidth={3.2}
              strokeLinecap="round"
              strokeDasharray="10 8"
            />
            <path
              d={ribbonPath}
              fill="none"
              stroke="#2dd4bf"
              strokeOpacity="0.16"
              strokeWidth={12}
              strokeLinecap="round"
            />
          </>
        )}
      </svg>

      {/* Fading wind sparkles */}
      {trail.map((pt) => (
        <span
          key={pt.id}
          className="absolute rounded-full bg-[#2dd4bf] dark:bg-[#5eead4]"
          style={{
            left: pt.x - pt.size / 2,
            top: pt.y - pt.size / 2,
            width: pt.size,
            height: pt.size,
            boxShadow: '0 0 8px rgba(45,212,191,0.8)',
            animation: 'glyder-sparkle 0.9s ease-out forwards',
          }}
        />
      ))}

      {/* The Flying Glyder Logo (Launches from Top-Right Tree → Lands on Bottom-Left Tree) */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: gliderSize,
          height: gliderSize,
          transform: `translate3d(${(flightState.x - gliderSize / 2).toFixed(1)}px, ${(flightState.y - gliderSize / 2).toFixed(1)}px, 0) scale(${scaleBoost.toFixed(3)})`,
          willChange: 'transform',
        }}
      >
        <div
          className="relative w-full h-full flex items-center justify-center"
          style={{
            transform: `rotate(${flightState.angle.toFixed(1)}deg) scaleX(${flightState.facing})`,
            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <div
            className="glyder-aura absolute inset-[-12px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(20,184,166,0.42) 0%, rgba(45,212,191,0.16) 46%, transparent 72%)',
            }}
          />
          <div className="glyder-bob relative w-full h-full flex items-center justify-center">
            <img
              src={logoSrc}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain drop-shadow-[0_12px_20px_rgba(15,118,110,0.45)] dark:drop-shadow-[0_12px_24px_rgba(45,212,191,0.55)]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
