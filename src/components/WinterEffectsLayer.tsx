import React, { useEffect, useLayoutEffect, useRef } from 'react';

export type WinterEffectMode = 'festive' | 'snow' | 'off';

const STORAGE_KEY = 'meridian_winter_fx';

export function loadWinterEffectMode(): WinterEffectMode {
  try {
    if (typeof window === 'undefined') return 'off';
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'festive' || raw === 'snow' || raw === 'off') return raw;
    return 'off';
  } catch {
    return 'off';
  }
}

export function saveWinterEffectMode(mode: WinterEffectMode): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, mode);
    }
  } catch {
    // Ignore storage quota errors
  }
}

interface Snowflake {
  x: number;
  y: number;
  depth: 0 | 1 | 2; // 0 = far dust, 1 = mid soft flake, 2 = near bokeh/crystal
  radius: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  driftAmp2: number;
  phase: number;
  opacity: number;
  rotation: number;
  rotSpeed: number;
  isCrystal: boolean;
  vx: number;
  vyBoost: number;
  twinklePhase: number;
}

interface SparkleMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
}

interface WinterEffectsLayerProps {
  mode: WinterEffectMode;
  effectiveMode: 'light' | 'dark';
  /** Enables lush scatterable snow clumps on InteractiveSnowCap surfaces and bottom rim (used on LoginScreen). */
  interactivePiles?: boolean;
}

interface BurstFlake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  opacity: number;
  rotation: number;
  rotSpeed: number;
  phase: number;
  isCrystal: boolean;
  life: number;
  maxLife: number;
}

interface RegisteredSnowCap {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  maxHeight: number;
  baseY: number;
  inset: number;
  rounded: boolean;
  isDark: boolean;
  heights: Float32Array;
  dirty: boolean;
  settleFrames: number;
  // Viewport-space cache for hit-testing & landing (updated safely at top of rAF / pointer events)
  vx: number;
  vy: number;
  vw: number;
}

const activeSnowCaps = new Set<RegisteredSnowCap>();

function seedSnowClumpHeights(arr: Float32Array, maxH: number, taperedEnds: boolean) {
  const n = arr.length;
  const seed1 = Math.random() * Math.PI * 2;
  const seed2 = Math.random() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) : 0.5;
    const mound =
      0.54 +
      0.22 * Math.sin(u * Math.PI * 4.5 + seed1) +
      0.14 * Math.cos(u * Math.PI * 9.2 + seed2) +
      0.08 * Math.sin(u * Math.PI * 16.0);
    const edgeFade = taperedEnds ? Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) : 1;
    const taper = taperedEnds ? Math.pow(edgeFade, 0.42) : 1;
    arr[i] = Math.max(taperedEnds ? 0 : maxH * 0.16, Math.min(maxH, maxH * mound * taper));
  }
}

function paintSnowCapCanvas(cap: RegisteredSnowCap) {
  const { ctx, width, height, baseY, heights, rounded, isDark } = cap;
  const n = heights.length;
  ctx.clearRect(0, 0, width, height);
  if (n < 2 || width <= 0) return;

  let peak = 0;
  for (let i = 0; i < n; i++) {
    if (heights[i] > peak) peak = heights[i];
  }
  if (peak < 0.6) return;

  const step = width / (n - 1);
  ctx.beginPath();
  ctx.moveTo(0, baseY + (rounded ? 2 : 0));
  for (let i = 0; i < n; i++) {
    const px = i * step;
    const py = baseY - heights[i];
    if (i === 0) {
      ctx.lineTo(px, py);
    } else {
      const prevX = (i - 1) * step;
      const prevY = baseY - heights[i - 1];
      ctx.quadraticCurveTo(prevX, prevY, (prevX + px) * 0.5, (prevY + py) * 0.5);
    }
  }
  ctx.lineTo(width, baseY - heights[n - 1]);
  ctx.lineTo(width, baseY + (rounded ? 2 : 0));
  ctx.closePath();

  ctx.lineWidth = isDark ? 2 : 2.4;
  ctx.strokeStyle = isDark
    ? 'rgba(254, 243, 199, 0.22)'
    : 'rgba(180, 160, 140, 0.34)';
  ctx.stroke();

  ctx.fillStyle = isDark ? 'rgba(248, 252, 255, 0.96)' : 'rgba(255, 255, 255, 0.98)';
  ctx.fill();

  ctx.fillStyle = isDark ? 'rgba(245, 235, 220, 0.28)' : 'rgba(253, 230, 200, 0.42)';
  ctx.fillRect(rounded ? 6 : 0, baseY - 1.5, Math.max(0, width - (rounded ? 12 : 0)), 2.5);

  // Subtle crisp frost specks baked in (only redrawn when clump changes)
  ctx.beginPath();
  let hasSpeck = false;
  for (let i = 4; i < n - 4; i += 6) {
    if (heights[i] < 3.5) continue;
    const gx = i * step;
    const gy = baseY - heights[i] + 2;
    ctx.moveTo(gx + 1.2, gy);
    ctx.arc(gx, gy, 1.2, 0, Math.PI * 2);
    hasSpeck = true;
  }
  if (hasSpeck) {
    ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.78)' : 'rgba(245, 220, 180, 0.65)';
    ctx.fill();
  }
}

interface InteractiveSnowCapProps {
  active: boolean;
  effectiveMode: 'light' | 'dark';
  variant?: 'card' | 'pill';
  inset?: number;
}

/**
 * Renders an accumulated, scatterable snow clump directly inside a scrolling card/button.
 * Because it lives in the card's own compositor layer, scrolling has ZERO visual lag or desync.
 */
export const InteractiveSnowCap: React.FC<InteractiveSnowCapProps> = ({
  active,
  effectiveMode,
  variant = 'card',
  inset = variant === 'pill' ? 18 : 24,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDark = effectiveMode === 'dark';
  const maxHeight = variant === 'pill' ? 11 : 17;
  const padTop = 3;
  const padBottom = 4;
  const canvasHeight = maxHeight + padTop + padBottom;

  useLayoutEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.25 : 1.5);
    let cssWidth = Math.max(24, canvas.clientWidth || 160);
    const desiredSamples = Math.max(18, Math.min(84, Math.round(cssWidth / 7)));
    const heights = new Float32Array(desiredSamples);
    seedSnowClumpHeights(heights, maxHeight * 0.85, true);

    const entry: RegisteredSnowCap = {
      canvas,
      ctx,
      width: cssWidth,
      height: canvasHeight,
      maxHeight,
      baseY: maxHeight + padTop,
      inset,
      rounded: true,
      isDark,
      heights,
      dirty: true,
      settleFrames: 0,
      vx: 0,
      vy: -999,
      vw: cssWidth,
    };

    const resizeCanvas = () => {
      const nextW = Math.max(24, canvas.clientWidth);
      const nextSamples = Math.max(18, Math.min(84, Math.round(nextW / 7)));
      if (Math.abs(entry.heights.length - nextSamples) > 4) {
        const nextH = new Float32Array(nextSamples);
        const oldN = entry.heights.length;
        for (let i = 0; i < nextSamples; i++) {
          const src = (i / Math.max(1, nextSamples - 1)) * (oldN - 1);
          const i0 = Math.floor(src);
          const i1 = Math.min(oldN - 1, i0 + 1);
          const f = src - i0;
          nextH[i] = entry.heights[i0] * (1 - f) + entry.heights[i1] * f;
        }
        entry.heights = nextH;
      }
      cssWidth = nextW;
      entry.width = nextW;
      entry.vw = nextW;
      canvas.width = Math.floor(nextW * dpr);
      canvas.height = Math.floor(canvasHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintSnowCapCanvas(entry);
      entry.dirty = false;
    };

    resizeCanvas();
    activeSnowCaps.add(entry);

    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => resizeCanvas())
      : null;
    ro?.observe(canvas);

    return () => {
      activeSnowCaps.delete(entry);
      ro?.disconnect();
    };
  }, [active, isDark, maxHeight, canvasHeight, inset]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute z-20 select-none"
      style={{
        top: -(maxHeight + padTop - 2),
        left: inset,
        width: `calc(100% - ${inset * 2}px)`,
        height: canvasHeight,
        transform: 'translateZ(0)',
      }}
      aria-hidden="true"
    />
  );
};

interface SnowCapProps {
  effectiveMode: 'light' | 'dark';
  variant?: 'bar' | 'card' | 'pill';
  className?: string;
}

/**
 * Soft sculpted snow drift resting along the top edge of horizontal UI bars,
 * floating banners, and cards. Zero layout shift and zero pointer blocking.
 */
export const SnowCap: React.FC<SnowCapProps> = ({
  effectiveMode,
  variant = 'card',
  className = '',
}) => {
  const isDark = effectiveMode === 'dark';
  const fillColor = isDark ? 'rgba(248, 252, 255, 0.94)' : 'rgba(255, 255, 255, 0.98)';
  const shadowColor = isDark
    ? 'rgba(254, 243, 199, 0.28)'
    : 'rgba(196, 175, 150, 0.48)';
  const highlightColor = isDark
    ? 'rgba(255, 255, 255, 0.95)'
    : 'rgba(226, 240, 255, 0.85)';

  if (variant === 'pill') {
    return (
      <div
        className={`pointer-events-none absolute -top-[6px] left-5 right-5 h-[9px] select-none overflow-visible ${className}`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 360 14"
          preserveAspectRatio="none"
          className="w-full h-full overflow-visible"
          style={{ filter: `drop-shadow(0 1px 1.5px ${shadowColor})` }}
        >
          <path
            d="M4,12 C14,4 30,2 44,7 C58,12 72,1 92,5 C112,9 124,10 138,11 C156,11 168,3 186,6 C204,9 216,11 232,11 C250,11 264,2 284,6 C302,10 318,3 336,7 C348,10 354,11 356,12 Z"
            fill={fillColor}
          />
          <path
            d="M12,9 C24,4 38,4 46,8 M72,6 C86,2 104,4 114,8 M168,6 C182,3 196,5 204,9 M262,7 C278,3 296,5 304,9 M318,7 C330,4 342,6 348,9"
            stroke={highlightColor}
            strokeWidth="1.2"
            strokeLinecap="round"
            fill="none"
            opacity="0.7"
          />
        </svg>
      </div>
    );
  }

  if (variant === 'bar') {
    return (
      <div
        className={`pointer-events-none absolute -top-[6px] left-0 right-0 h-[8px] select-none overflow-hidden ${className}`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 1200 14"
          preserveAspectRatio="none"
          className="w-full h-full"
          style={{ filter: `drop-shadow(0 1px 1.5px ${shadowColor})` }}
        >
          <path
            d="M0,14 L0,10 C32,4 66,9 98,6 C134,2 162,10 198,8 C236,6 266,2 308,7 C346,11 384,5 422,8 C462,11 496,2 536,6 C576,10 612,11 652,7 C690,3 726,9 766,6 C806,3 842,10 882,8 C924,5 960,2 1002,7 C1042,11 1076,4 1116,7 C1148,9 1176,5 1200,9 L1200,14 Z"
            fill={fillColor}
          />
        </svg>
      </div>
    );
  }

  // variant === 'card'
  return (
    <div
      className={`pointer-events-none absolute -top-[7px] left-6 right-6 h-[11px] select-none overflow-visible z-20 ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 420 18"
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
        style={{ filter: `drop-shadow(0 1.5px 2px ${shadowColor})` }}
      >
        {/* Left soft snow pillow */}
        <path
          d="M2,15 C14,4 38,2 58,8 C78,13 94,4 116,8 C134,11 146,13 154,15 Z"
          fill={fillColor}
        />
        {/* Center-right lush snow drift */}
        <path
          d="M174,15 C192,10 212,2 238,6 C260,9 272,13 288,12 C304,11 318,3 340,7 C360,10 374,4 396,9 C408,12 414,13 418,15 Z"
          fill={fillColor}
        />
        {/* Subtle frost glints */}
        <circle cx="44" cy="7" r="1.4" fill={highlightColor} opacity="0.9" />
        <circle cx="236" cy="7" r="1.5" fill={highlightColor} opacity="0.9" />
        <circle cx="342" cy="8" r="1.3" fill={highlightColor} opacity="0.85" />
      </svg>
    </div>
  );
};

const GARLAND_BULB_COLORS = [
  { fill: '#ef4444', glow: 'rgba(239, 68, 68, 0.55)' },
  { fill: '#16a34a', glow: 'rgba(16, 185, 129, 0.55)' },
  { fill: '#f59e0b', glow: 'rgba(245, 158, 11, 0.6)' },
  { fill: '#f59e0b', glow: 'rgba(245, 158, 11, 0.55)' },
];

const CornerFrostSvg: React.FC<{
  className?: string;
  isDark: boolean;
}> = ({ className = '', isDark }) => (
  <svg
    viewBox="0 0 120 120"
    className={className}
    fill="none"
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="frostGlow" cx="0%" cy="0%" r="100%">
        <stop offset="0%" stopColor={isDark ? '#fde68a' : '#fcd34d'} stopOpacity={isDark ? '0.24' : '0.28'} />
        <stop offset="55%" stopColor={isDark ? '#fcd34d' : '#fdba74'} stopOpacity={isDark ? '0.07' : '0.09'} />
        <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
      </radialGradient>
    </defs>
    <path d="M0 0 H120 C75 18 18 75 0 120 Z" fill="url(#frostGlow)" />
    <g
      stroke={isDark ? 'rgba(255, 245, 230, 0.34)' : 'rgba(245, 158, 11, 0.34)'}
      strokeWidth="1"
      strokeLinecap="round"
    >
      <path d="M8 8 L42 42 M18 8 L32 22 M8 18 L22 32" />
      <path d="M26 26 L36 16 M26 26 L16 36" />
      <path d="M48 10 L68 18 M56 13 L61 6" />
      <path d="M10 48 L18 68 M13 56 L6 61" />
      <circle cx="42" cy="42" r="1.4" fill={isDark ? 'rgba(255,255,255,0.48)' : 'rgba(245, 158, 11,0.42)'} stroke="none" />
      <circle cx="24" cy="12" r="1" fill={isDark ? 'rgba(255,255,255,0.4)' : 'rgba(245, 158, 11,0.38)'} stroke="none" />
      <circle cx="12" cy="24" r="1" fill={isDark ? 'rgba(255,255,255,0.4)' : 'rgba(245, 158, 11,0.38)'} stroke="none" />
    </g>
  </svg>
);

/**
 * Pre-renders reusable offscreen sprite canvases once per theme so every flake
 * draws with a single GPU-accelerated drawImage() call instead of expensive
 * per-frame path/stroke/rotate sequences.
 */
function buildSnowSprites(isDark: boolean) {
  // 1. Soft luminous bokeh snow puff (32x32)
  const bokeh = document.createElement('canvas');
  bokeh.width = 32;
  bokeh.height = 32;
  const bCtx = bokeh.getContext('2d');
  if (bCtx) {
    const g = bCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
    if (isDark) {
      g.addColorStop(0, 'rgba(255, 255, 255, 1)');
      g.addColorStop(0.35, 'rgba(238, 247, 255, 0.82)');
      g.addColorStop(0.7, 'rgba(254, 243, 199, 0.25)');
      g.addColorStop(1, 'rgba(254, 243, 199, 0)');
    } else {
      g.addColorStop(0, 'rgba(255, 255, 255, 1)');
      g.addColorStop(0.42, 'rgba(250, 235, 215, 0.85)');
      g.addColorStop(0.78, 'rgba(245, 220, 180, 0.35)');
      g.addColorStop(1, 'rgba(245, 220, 180, 0)');
    }
    bCtx.fillStyle = g;
    bCtx.fillRect(0, 0, 32, 32);
  }

  // 2. Crisp distant micro-speck (16x16)
  const speck = document.createElement('canvas');
  speck.width = 16;
  speck.height = 16;
  const sCtx = speck.getContext('2d');
  if (sCtx) {
    const g = sCtx.createRadialGradient(8, 8, 0.5, 8, 8, 7);
    if (isDark) {
      g.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      g.addColorStop(0.55, 'rgba(226, 240, 255, 0.55)');
      g.addColorStop(1, 'rgba(226, 240, 255, 0)');
    } else {
      g.addColorStop(0, 'rgba(214, 190, 160, 0.95)');
      g.addColorStop(0.55, 'rgba(240, 225, 205, 0.48)');
      g.addColorStop(1, 'rgba(240, 225, 205, 0)');
    }
    sCtx.fillStyle = g;
    sCtx.fillRect(0, 0, 16, 16);
  }

  // 3. Delicate 6-point crystalline star flake (40x40)
  const crystal = document.createElement('canvas');
  crystal.width = 40;
  crystal.height = 40;
  const cCtx = crystal.getContext('2d');
  if (cCtx) {
    cCtx.translate(20, 20);
    cCtx.strokeStyle = isDark ? 'rgba(244, 250, 255, 0.95)' : 'rgba(200, 175, 145, 0.92)';
    cCtx.lineWidth = 1.6;
    cCtx.lineCap = 'round';
    const r = 15;
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI) / 3;
      const dx = Math.cos(angle) * r;
      const dy = Math.sin(angle) * r;
      cCtx.beginPath();
      cCtx.moveTo(-dx, -dy);
      cCtx.lineTo(dx, dy);
      cCtx.stroke();

      const barbLen = r * 0.34;
      const bx = Math.cos(angle) * (r * 0.58);
      const by = Math.sin(angle) * (r * 0.58);
      for (const dir of [-1, 1]) {
        const a1 = angle + 0.58;
        const a2 = angle - 0.58;
        cCtx.beginPath();
        cCtx.moveTo(bx * dir, by * dir);
        cCtx.lineTo(bx * dir + Math.cos(a1) * barbLen * dir, by * dir + Math.sin(a1) * barbLen * dir);
        cCtx.moveTo(bx * dir, by * dir);
        cCtx.lineTo(bx * dir + Math.cos(a2) * barbLen * dir, by * dir + Math.sin(a2) * barbLen * dir);
        cCtx.stroke();
      }
    }
    const core = cCtx.createRadialGradient(0, 0, 0, 0, 0, 5);
    core.addColorStop(0, isDark ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.9)');
    core.addColorStop(1, 'rgba(255, 255, 255, 0)');
    cCtx.fillStyle = core;
    cCtx.beginPath();
    cCtx.arc(0, 0, 5, 0, Math.PI * 2);
    cCtx.fill();
  }

  // 4. Soft cursor snow-glow halo (56x56) — zero per-frame radial gradient allocation
  const cursorGlow = document.createElement('canvas');
  cursorGlow.width = 56;
  cursorGlow.height = 56;
  const gCtx = cursorGlow.getContext('2d');
  if (gCtx) {
    const g = gCtx.createRadialGradient(28, 28, 1, 28, 28, 27);
    if (isDark) {
      g.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
      g.addColorStop(0.45, 'rgba(255, 245, 230, 0.12)');
      g.addColorStop(1, 'rgba(255, 245, 230, 0)');
    } else {
      g.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
      g.addColorStop(0.5, 'rgba(250, 230, 200, 0.16)');
      g.addColorStop(1, 'rgba(250, 230, 200, 0)');
    }
    gCtx.fillStyle = g;
    gCtx.fillRect(0, 0, 56, 56);
  }

  return { bokeh, speck, crystal, cursorGlow };
}

export const WinterEffectsLayer: React.FC<WinterEffectsLayerProps> = ({
  mode,
  effectiveMode,
  interactivePiles = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const windTargetRef = useRef<number>(0);
  const windCurrentRef = useRef<number>(0);
  const pointerRef = useRef<{ x: number; y: number; vx: number; activeMs: number; isTouch: boolean }>({
    x: -999,
    y: -999,
    vx: 0,
    activeMs: 0,
    isTouch: false,
  });
  const isDark = effectiveMode === 'dark';

  useEffect(() => {
    if (mode === 'off') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sprites = buildSnowSprites(isDark);

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = width < 768 ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 1.75);
    const BANK_SAMPLES = 42;
    const maxBankHeight = () => (width < 768 ? 8 : 12);
    let snowbank = new Float32Array(BANK_SAMPLES);
    const seedBank = () => {
      const cap = maxBankHeight();
      for (let i = 0; i < BANK_SAMPLES; i++) {
        const wave =
          Math.sin((i / BANK_SAMPLES) * Math.PI * 5) * 0.25 +
          Math.cos((i / BANK_SAMPLES) * Math.PI * 9 + 1.1) * 0.15;
        snowbank[i] = cap * (0.34 + wave * 0.35);
      }
    };
    seedBank();

    // Pre-cache static bottom snowbank gradient (rebuilt only on resize)
    let cachedSnowbankGrad: CanvasGradient | null = null;
    const rebuildGradients = () => {
      const cap = maxBankHeight();
      const grad = ctx.createLinearGradient(0, height - cap, 0, height);
      if (isDark) {
        grad.addColorStop(0, 'rgba(248, 252, 255, 0.42)');
        grad.addColorStop(0.55, 'rgba(255, 248, 235, 0.24)');
        grad.addColorStop(1, 'rgba(254, 243, 199, 0.14)');
      } else {
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
        grad.addColorStop(0.55, 'rgba(253, 240, 220, 0.55)');
        grad.addColorStop(1, 'rgba(253, 230, 200, 0.32)');
      }
      cachedSnowbankGrad = grad;
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = width < 768 ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedBank();
      rebuildGradients();
    };
    resize();

    const isMobile = width < 768;
    const targetCount = isMobile ? 48 : interactivePiles ? 104 : 88;

    const createFlake = (randomY: boolean): Snowflake => {
      const roll = Math.random();
      const depth: 0 | 1 | 2 = roll < 0.46 ? 0 : roll < 0.85 ? 1 : 2;
      const isCrystal = depth === 2 && Math.random() < 0.42;

      const radius =
        depth === 0
          ? 2.2 + Math.random() * 2.0
          : depth === 1
            ? 4.2 + Math.random() * 3.8
            : isCrystal
              ? 6.5 + Math.random() * 4.5
              : 7.5 + Math.random() * 6.0;

      const speedY =
        depth === 0
          ? 14 + Math.random() * 14
          : depth === 1
            ? 24 + Math.random() * 22
            : 34 + Math.random() * 28;

      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -18 - Math.random() * 36,
        depth,
        radius,
        speedY,
        driftAmp: depth === 0 ? 7 + Math.random() * 10 : 12 + Math.random() * 20,
        driftFreq: 0.35 + Math.random() * 0.7,
        driftAmp2: 4 + Math.random() * 8,
        phase: Math.random() * Math.PI * 2,
        opacity:
          depth === 0
            ? 0.28 + Math.random() * 0.32
            : depth === 1
              ? 0.45 + Math.random() * 0.36
              : 0.5 + Math.random() * 0.4,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * (isCrystal ? 0.9 : 0.35),
        isCrystal,
        vx: 0,
        vyBoost: 0,
        twinklePhase: Math.random() * Math.PI * 2,
      };
    };

    const flakes: Snowflake[] = Array.from({ length: targetCount }, () => createFlake(true));
    const sparkles: SparkleMote[] = [];
    const MAX_SPARKLES = isMobile ? 22 : 44;

    // Interactive scatterable snow clumps + burst particles (only active when interactivePiles === true)
    const burstFlakes: BurstFlake[] = [];
    const MAX_BURST = isMobile ? 96 : 190;

    const bottomLedgeHeights = new Float32Array(isMobile ? 48 : 88);
    const bottomMaxHeight = () => (width < 768 ? 18 : 26);
    if (interactivePiles) {
      seedSnowClumpHeights(bottomLedgeHeights, bottomMaxHeight() * 0.78, false);
    }

    let lastCapSyncMs = -1000;
    const syncCapViewports = (force = false, nowMs = performance.now()) => {
      if (!interactivePiles || activeSnowCaps.size === 0) return;
      if (!force && nowMs - lastCapSyncMs < 80) return;
      lastCapSyncMs = nowMs;
      for (const cap of activeSnowCaps) {
        const rect = cap.canvas.getBoundingClientRect();
        cap.vx = rect.left;
        cap.vy = rect.top + cap.baseY;
        cap.vw = rect.width >= 10 ? rect.width : 0;
      }
    };

    const depositOnCap = (cap: RegisteredSnowCap, x: number, amount: number) => {
      const n = cap.heights.length;
      const u = (x - cap.vx) / Math.max(1, cap.vw);
      if (u < 0 || u > 1) return;
      const idx = Math.floor(u * (n - 1));
      const edgeTaper = Math.pow(Math.sin(u * Math.PI), 0.35);
      const localCap = cap.maxHeight * edgeTaper;
      for (let k = -2; k <= 2; k++) {
        const j = idx + k;
        if (j >= 0 && j < n) {
          const w = k === 0 ? 1 : Math.abs(k) === 1 ? 0.65 : 0.32;
          cap.heights[j] = Math.min(localCap, cap.heights[j] + amount * w);
        }
      }
      cap.dirty = true;
      cap.settleFrames = Math.max(cap.settleFrames, 4);
    };

    const depositOnBottom = (x: number, amount: number) => {
      const n = bottomLedgeHeights.length;
      const u = x / Math.max(1, width);
      if (u < 0 || u > 1) return;
      const idx = Math.floor(u * (n - 1));
      const localCap = bottomMaxHeight();
      for (let k = -2; k <= 2; k++) {
        const j = idx + k;
        if (j >= 0 && j < n) {
          const w = k === 0 ? 1 : Math.abs(k) === 1 ? 0.65 : 0.32;
          bottomLedgeHeights[j] = Math.min(localCap, bottomLedgeHeights[j] + amount * w);
        }
      }
    };

    const spawnBurst = (
      x: number,
      y: number,
      count: number,
      impulseX: number,
      impulseY: number,
      spreadSpeed: number
    ) => {
      for (let i = 0; i < count; i++) {
        if (burstFlakes.length >= MAX_BURST) break;
        const angle = -Math.PI * (0.1 + Math.random() * 0.8);
        const spd = spreadSpeed * (0.45 + Math.random() * 0.95);
        burstFlakes.push({
          x: x + (Math.random() - 0.5) * 18,
          y: y - Math.random() * 6,
          vx: Math.cos(angle) * spd + impulseX * (0.35 + Math.random() * 0.55) + (Math.random() - 0.5) * 40,
          vy: Math.sin(angle) * spd + impulseY * 0.25 - Math.random() * 32,
          radius: 2.2 + Math.random() * 4.4,
          opacity: 0.7 + Math.random() * 0.3,
          rotation: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 4.5,
          phase: Math.random() * Math.PI * 2,
          isCrystal: Math.random() < 0.16,
          life: 0,
          maxLife: 1.8 + Math.random() * 1.9,
        });
      }
    };

    const scatterLedgesAt = (
      px: number,
      py: number,
      vx: number,
      vy: number,
      radiusPx: number,
      strength: number
    ) => {
      if (!interactivePiles) return;
      syncCapViewports(true);
      let totalScooped = 0;

      // 1. Check DOM-attached snow caps
      for (const cap of activeSnowCaps) {
        if (cap.vw < 10) continue;
        if (px < cap.vx - radiusPx || px > cap.vx + cap.vw + radiusPx) continue;
        if (py < cap.vy - cap.maxHeight - radiusPx * 0.9 || py > cap.vy + radiusPx * 0.85) continue;

        const n = cap.heights.length;
        const step = cap.vw / Math.max(1, n - 1);
        let scooped = 0;

        for (let i = 0; i < n; i++) {
          const sx = cap.vx + i * step;
          const distX = sx - px;
          const absDx = Math.abs(distX);
          if (absDx > radiusPx) continue;
          const curH = cap.heights[i];
          if (curH <= 0.3) continue;

          const falloff = Math.cos((absDx / radiusPx) * (Math.PI * 0.5));
          const scoop = Math.min(curH, curH * falloff * falloff * strength);
          cap.heights[i] -= scoop;
          scooped += scoop;

          const pushDir = distX >= 0 ? 1 : -1;
          const ridgeIdx = i + pushDir * 3;
          if (ridgeIdx >= 0 && ridgeIdx < n) {
            cap.heights[ridgeIdx] = Math.min(
              cap.maxHeight * 1.15,
              cap.heights[ridgeIdx] + scoop * 0.18
            );
          }
        }

        if (scooped > 0.35) {
          cap.dirty = true;
          cap.settleFrames = 14;
          totalScooped += scooped;
          const burstCount = Math.min(isMobile ? 14 : 24, Math.max(3, Math.round(scooped * 0.42)));
          spawnBurst(px, Math.min(py, cap.vy - 2), burstCount, vx * 2.4, vy * 1.4, 95);
        }
      }

      // 2. Check bottom viewport snowbank
      const bMaxH = bottomMaxHeight();
      if (py >= height - bMaxH - radiusPx * 0.9 && py <= height + radiusPx * 0.85) {
        const n = bottomLedgeHeights.length;
        const step = width / Math.max(1, n - 1);
        let scooped = 0;

        for (let i = 0; i < n; i++) {
          const sx = i * step;
          const distX = sx - px;
          const absDx = Math.abs(distX);
          if (absDx > radiusPx) continue;
          const curH = bottomLedgeHeights[i];
          if (curH <= 0.3) continue;

          const falloff = Math.cos((absDx / radiusPx) * (Math.PI * 0.5));
          const scoop = Math.min(curH, curH * falloff * falloff * strength);
          bottomLedgeHeights[i] -= scoop;
          scooped += scoop;

          const pushDir = distX >= 0 ? 1 : -1;
          const ridgeIdx = i + pushDir * 3;
          if (ridgeIdx >= 0 && ridgeIdx < n) {
            bottomLedgeHeights[ridgeIdx] = Math.min(
              bMaxH * 1.15,
              bottomLedgeHeights[ridgeIdx] + scoop * 0.18
            );
          }
        }

        if (scooped > 0.35) {
          totalScooped += scooped;
          const burstCount = Math.min(isMobile ? 14 : 24, Math.max(3, Math.round(scooped * 0.42)));
          spawnBurst(px, Math.min(py, height - 2), burstCount, vx * 2.4, vy * 1.4, 95);
        }
      }

      if (totalScooped < 0.35 && burstFlakes.length < MAX_BURST * 0.75) {
        spawnBurst(px, py, isMobile ? 2 : 4, vx * 1.8, vy, 58);
      }
    };

    const drawBottomInteractiveBank = (nowSec: number) => {
      const n = bottomLedgeHeights.length;
      if (n < 2) return;
      const step = width / (n - 1);

      for (let i = 1; i < n - 1; i++) {
        const avg = (bottomLedgeHeights[i - 1] + bottomLedgeHeights[i + 1]) * 0.5;
        bottomLedgeHeights[i] = bottomLedgeHeights[i] * 0.96 + avg * 0.04;
      }

      let peak = 0;
      for (let i = 0; i < n; i++) {
        if (bottomLedgeHeights[i] > peak) peak = bottomLedgeHeights[i];
      }
      if (peak < 0.6) return;

      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i < n; i++) {
        const px = i * step;
        const py = height - bottomLedgeHeights[i];
        if (i === 0) {
          ctx.lineTo(px, py);
        } else {
          const prevX = (i - 1) * step;
          const prevY = height - bottomLedgeHeights[i - 1];
          ctx.quadraticCurveTo(prevX, prevY, (prevX + px) * 0.5, (prevY + py) * 0.5);
        }
      }
      ctx.lineTo(width, height - bottomLedgeHeights[n - 1]);
      ctx.lineTo(width, height);
      ctx.closePath();

      ctx.lineWidth = isDark ? 2 : 2.5;
      ctx.strokeStyle = isDark ? 'rgba(254, 243, 199, 0.22)' : 'rgba(180, 160, 140, 0.34)';
      ctx.stroke();

      ctx.fillStyle = isDark ? 'rgba(244, 250, 255, 0.86)' : 'rgba(255, 255, 255, 0.98)';
      ctx.fill();

      ctx.beginPath();
      let hasGlint = false;
      for (let i = 3; i < n - 3; i += 8) {
        if (bottomLedgeHeights[i] < 4) continue;
        const glint = Math.sin(nowSec * 2.1 + i * 1.45);
        if (glint > 0.72) {
          const gx = i * step;
          const gy = height - bottomLedgeHeights[i] + 1.5;
          ctx.moveTo(gx + 1.5, gy);
          ctx.arc(gx, gy, 1.5, 0, Math.PI * 2);
          hasGlint = true;
        }
      }
      if (hasGlint) {
        ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.82)' : 'rgba(236, 200, 150, 0.72)';
        ctx.fill();
      }
    };

    const depositSnow = (x: number, amount: number) => {
      const idx = Math.floor((x / Math.max(1, width)) * (BANK_SAMPLES - 1));
      const cap = maxBankHeight();
      for (let k = -1; k <= 1; k++) {
        const j = idx + k;
        if (j >= 0 && j < BANK_SAMPLES) {
          const factor = k === 0 ? 1 : 0.45;
          snowbank[j] = Math.min(cap, snowbank[j] + amount * factor);
        }
      }
    };

    const drawSnowbank = (nowSec: number) => {
      // Gently smooth and melt tiny excess so drifts breathe organically
      const cap = maxBankHeight();
      const baseFloor = cap * 0.3;
      for (let i = 1; i < BANK_SAMPLES - 1; i++) {
        snowbank[i] =
          snowbank[i] * 0.9985 + (snowbank[i - 1] + snowbank[i + 1]) * 0.00075;
        if (snowbank[i] > cap * 0.72) {
          snowbank[i] = Math.max(baseFloor, snowbank[i] - 0.004);
        }
      }

      const step = width / (BANK_SAMPLES - 1);
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i < BANK_SAMPLES; i++) {
        const px = i * step;
        const py = height - snowbank[i];
        if (i === 0) {
          ctx.lineTo(px, py);
        } else {
          const prevX = (i - 1) * step;
          const prevY = height - snowbank[i - 1];
          const midX = (prevX + px) * 0.5;
          const midY = (prevY + py) * 0.5;
          ctx.quadraticCurveTo(prevX, prevY, midX, midY);
        }
      }
      ctx.lineTo(width, height - snowbank[BANK_SAMPLES - 1]);
      ctx.lineTo(width, height);
      ctx.closePath();

      ctx.fillStyle =
        cachedSnowbankGrad ||
        (isDark ? 'rgba(236, 246, 255, 0.3)' : 'rgba(255, 255, 255, 0.82)');
      ctx.fill();

      // Batched frost glints along snowbank crest (single beginPath/fill)
      ctx.beginPath();
      let hasGlint = false;
      for (let i = 2; i < BANK_SAMPLES - 2; i += 7) {
        const glint = Math.sin(nowSec * 1.9 + i * 1.7);
        if (glint > 0.68) {
          const gx = i * step;
          const gy = height - snowbank[i] + 1;
          ctx.moveTo(gx + 1.5, gy);
          ctx.arc(gx, gy, 1.5, 0, Math.PI * 2);
          hasGlint = true;
        }
      }
      if (hasGlint) {
        ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.7)' : 'rgba(236, 200, 150, 0.65)';
        ctx.fill();
      }
    };

    const renderFrame = (dtSec: number, nowSec: number, nowMs: number) => {
      ctx.clearRect(0, 0, width, height);

      if (interactivePiles) {
        syncCapViewports(false, nowMs);
      }

      // Gentle ambient wind gust wave + pointer breeze decay
      const ambientGust =
        Math.sin(nowSec * 0.24) * 12 + Math.sin(nowSec * 0.61 + 2.0) * 6;
      windCurrentRef.current +=
        (windTargetRef.current - windCurrentRef.current) * Math.min(1, dtSec * 3.2);
      windTargetRef.current *= Math.pow(0.92, dtSec * 60);
      const totalWind = ambientGust + windCurrentRef.current;

      const ptr = pointerRef.current;
      const ptrAge = nowMs - ptr.activeMs;
      const ptrActive = ptr.activeMs > 0 && ptrAge < 900;

      // Subtle glowing snow puff trailing desktop mouse cursor via pre-rendered sprite
      if (!ptr.isTouch && ptr.activeMs > 0 && ptrAge < 1100) {
        const fade = Math.max(0, 1 - ptrAge / 1100);
        ctx.globalAlpha = fade;
        ctx.drawImage(sprites.cursorGlow, ptr.x - 28, ptr.y - 28, 56, 56);
        ctx.globalAlpha = 1;
      }

      // Draw all 3 depth layers using pre-rendered sprites
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (!prefersReducedMotion) {
          if (ptrActive && f.depth >= 1) {
            const dx = f.x - ptr.x;
            const dy = f.y - ptr.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > 1 && distSq < 5600) {
              const dist = Math.sqrt(distSq);
              const force = (1 - dist / 75) * 42 * dtSec;
              f.vx += (dx / dist) * force + ptr.vx * 0.015;
              f.vyBoost += (dy / dist) * force * 0.5;
            }
          }

          f.vx *= Math.pow(0.92, dtSec * 60);
          f.vyBoost *= Math.pow(0.92, dtSec * 60);

          const sway =
            Math.sin(nowSec * f.driftFreq + f.phase) * f.driftAmp +
            Math.cos(nowSec * f.driftFreq * 1.9 + f.phase) * f.driftAmp2;
          const depthWind = f.depth === 0 ? 0.35 : f.depth === 1 ? 0.7 : 1.05;

          const prevY = f.y;
          f.y += (f.speedY + f.vyBoost) * dtSec;
          f.x += (sway + totalWind * depthWind + f.vx) * dtSec;
          f.rotation += f.rotSpeed * dtSec;

          let landed = false;
          if (interactivePiles && f.depth >= 1 && activeSnowCaps.size > 0) {
            for (const cap of activeSnowCaps) {
              if (cap.vw >= 10 && f.x >= cap.vx && f.x <= cap.vx + cap.vw) {
                const n = cap.heights.length;
                const idx = Math.min(n - 1, Math.max(0, Math.floor(((f.x - cap.vx) / Math.max(1, cap.vw)) * (n - 1))));
                const surfaceY = cap.vy - cap.heights[idx];
                if (prevY <= surfaceY + 4 && f.y >= surfaceY) {
                  depositOnCap(cap, f.x, f.depth === 2 ? 0.42 : 0.22);
                  f.y = -14 - Math.random() * 22;
                  f.x = Math.random() * width;
                  f.vx = 0;
                  f.vyBoost = 0;
                  landed = true;
                  break;
                }
              }
            }
          }

          if (!landed) {
            const bottomSurfaceY = interactivePiles
              ? height - bottomLedgeHeights[Math.min(bottomLedgeHeights.length - 1, Math.max(0, Math.floor((f.x / Math.max(1, width)) * (bottomLedgeHeights.length - 1))))] + 4
              : height - snowbank[Math.min(BANK_SAMPLES - 1, Math.max(0, Math.floor((f.x / Math.max(1, width)) * (BANK_SAMPLES - 1))))] + 4;
            if (f.y > bottomSurfaceY) {
              if (interactivePiles) {
                depositOnBottom(f.x, f.depth === 2 ? 0.45 : 0.24);
              } else {
                depositSnow(f.x, f.depth === 2 ? 0.24 : 0.12);
              }
              f.y = -14 - Math.random() * 22;
              f.x = Math.random() * width;
              f.vx = 0;
              f.vyBoost = 0;
            }
          }
          if (f.x > width + 18) f.x = -14;
          else if (f.x < -18) f.x = width + 14;
        }

        const twinkle =
          f.depth === 0
            ? 0.8 + 0.2 * Math.sin(nowSec * 2.2 + f.twinklePhase)
            : 0.88 + 0.12 * Math.sin(nowSec * 1.6 + f.twinklePhase);
        ctx.globalAlpha = Math.max(0.1, Math.min(1, f.opacity * twinkle));

        const size = f.radius * 2;
        if (f.isCrystal) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rotation);
          ctx.drawImage(sprites.crystal, -f.radius, -f.radius, size, size);
          ctx.restore();
        } else if (f.depth === 0) {
          ctx.drawImage(sprites.speck, f.x - f.radius, f.y - f.radius, size, size);
        } else {
          ctx.drawImage(sprites.bokeh, f.x - f.radius, f.y - f.radius, size, size);
        }
      }

      // Update & draw scattered snow clump burst particles (with gravity + re-clumping!)
      if (interactivePiles && burstFlakes.length > 0) {
        for (let i = burstFlakes.length - 1; i >= 0; i--) {
          const b = burstFlakes[i];
          b.life += dtSec;
          if (b.life >= b.maxLife) {
            burstFlakes.splice(i, 1);
            continue;
          }
          const prevY = b.y;
          b.vx *= Math.pow(0.955, dtSec * 60);
          b.vy += 240 * dtSec;
          b.vy = Math.min(b.vy, 185);
          b.x += (b.vx + totalWind * 0.45 + Math.sin(nowSec * 3.1 + b.phase) * 16) * dtSec;
          b.y += b.vy * dtSec;
          b.rotation += b.rotSpeed * dtSec;

          if (b.vy > 0 && b.life > 0.18) {
            let settled = false;
            for (const cap of activeSnowCaps) {
              if (cap.vw >= 10 && b.x >= cap.vx && b.x <= cap.vx + cap.vw) {
                const n = cap.heights.length;
                const idx = Math.min(n - 1, Math.max(0, Math.floor(((b.x - cap.vx) / Math.max(1, cap.vw)) * (n - 1))));
                const surfaceY = cap.vy - cap.heights[idx];
                if (prevY <= surfaceY + 8 && b.y >= surfaceY) {
                  depositOnCap(cap, b.x, 0.55);
                  burstFlakes.splice(i, 1);
                  settled = true;
                  break;
                }
              }
            }
            if (!settled) {
              const n = bottomLedgeHeights.length;
              const idx = Math.min(n - 1, Math.max(0, Math.floor((b.x / Math.max(1, width)) * (n - 1))));
              const surfaceY = height - bottomLedgeHeights[idx];
              if (prevY <= surfaceY + 8 && b.y >= surfaceY) {
                depositOnBottom(b.x, 0.55);
                burstFlakes.splice(i, 1);
                settled = true;
              }
            }
            if (settled) continue;
          }

          if (b.y > height + 20 || b.x < -30 || b.x > width + 30) {
            burstFlakes.splice(i, 1);
            continue;
          }

          const fade = b.life > b.maxLife * 0.72 ? (b.maxLife - b.life) / (b.maxLife * 0.28) : 1;
          ctx.globalAlpha = Math.max(0, Math.min(1, b.opacity * fade));
          const bs = b.radius * 2;
          if (b.isCrystal) {
            ctx.save();
            ctx.translate(b.x, b.y);
            ctx.rotate(b.rotation);
            ctx.drawImage(sprites.crystal, -b.radius, -b.radius, bs, bs);
            ctx.restore();
          } else {
            ctx.drawImage(sprites.bokeh, b.x - b.radius, b.y - b.radius, bs, bs);
          }
        }
      }

      // Draw short-lived interactive sparkle trail motes
      if (sparkles.length > 0) {
        for (let i = sparkles.length - 1; i >= 0; i--) {
          const m = sparkles[i];
          m.life += dtSec;
          if (m.life >= m.maxLife) {
            sparkles.splice(i, 1);
            continue;
          }
          m.x += (m.vx + totalWind * 0.25) * dtSec;
          m.y += m.vy * dtSec;
          m.vy += 18 * dtSec;
          const t = 1 - m.life / m.maxLife;
          ctx.globalAlpha = t * (isDark ? 0.85 : 0.72);
          const s = m.radius * (0.65 + t * 0.65);
          ctx.drawImage(sprites.bokeh, m.x - s, m.y - s, s * 2, s * 2);
        }
      }

      // Repaint DOM-attached caps ONLY when their heightmap changed (never during scroll!)
      if (interactivePiles && activeSnowCaps.size > 0) {
        for (const cap of activeSnowCaps) {
          if (cap.settleFrames > 0) {
            const n = cap.heights.length;
            for (let i = 1; i < n - 1; i++) {
              const avg = (cap.heights[i - 1] + cap.heights[i + 1]) * 0.5;
              cap.heights[i] = cap.heights[i] * 0.9 + avg * 0.1;
            }
            cap.settleFrames--;
            cap.dirty = true;
          }
          if (cap.dirty) {
            cap.dirty = false;
            paintSnowCapCanvas(cap);
          }
        }
      }

      ctx.globalAlpha = 1;
      if (interactivePiles) {
        drawBottomInteractiveBank(nowSec);
      } else {
        drawSnowbank(nowSec);
      }
    };

    if (prefersReducedMotion) {
      renderFrame(0, 0, 0);
      window.addEventListener('resize', resize);
      return () => {
        window.removeEventListener('resize', resize);
      };
    }

    let rafId: number | null = null;
    let lastTime = performance.now();

    const tick = (now: number) => {
      if (!document.hidden) {
        const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        renderFrame(dtSec, now / 1000, now);
      }
      lastTime = now;
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    let lastPointerX: number | null = null;
    let lastPointerY: number | null = null;
    let lastSpawnMs = 0;
    let lastScatterMs = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const nowMs = performance.now();
      const dx = lastPointerX !== null ? e.clientX - lastPointerX : 0;
      const dy = lastPointerY !== null ? e.clientY - lastPointerY : 0;
      if (lastPointerX !== null) {
        windTargetRef.current = Math.max(-68, Math.min(68, windTargetRef.current + dx * 0.35));
      }
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      pointerRef.current = {
        x: e.clientX,
        y: e.clientY,
        vx: dx,
        activeMs: nowMs,
        isTouch: e.pointerType === 'touch',
      };

      // Interactive plowing/scattering of snow clumps when dragging or hovering across them
      if (interactivePiles && nowMs - lastScatterMs > 34) {
        lastScatterMs = nowMs;
        const speed = Math.abs(dx) + Math.abs(dy);
        if (speed > 1.2 || e.buttons !== 0) {
          const strength = e.buttons !== 0 ? 0.56 : 0.3;
          scatterLedgesAt(e.clientX, e.clientY, dx, dy, isMobile ? 40 : 48, strength);
        }
      }

      // Emit a subtle sparkling puff when gliding across the UI
      if (nowMs - lastSpawnMs > (isMobile ? 75 : 42) && sparkles.length < MAX_SPARKLES) {
        lastSpawnMs = nowMs;
        const speed = Math.min(1, Math.abs(dx) / 12 + 0.3);
        sparkles.push({
          x: e.clientX + (Math.random() - 0.5) * 14,
          y: e.clientY + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 26 + dx * 0.6,
          vy: -8 + Math.random() * 24 * speed,
          radius: 3 + Math.random() * 3.8,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.4,
        });
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      if (interactivePiles) {
        scatterLedgesAt(e.clientX, e.clientY, 0, -20, isMobile ? 54 : 64, 0.72);
      }
      if (sparkles.length >= MAX_SPARKLES) return;
      const count = isMobile ? 4 : 6;
      for (let i = 0; i < count; i++) {
        if (sparkles.length >= MAX_SPARKLES) break;
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
        const spd = 18 + Math.random() * 28;
        sparkles.push({
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 10,
          radius: 2.8 + Math.random() * 3.5,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.38,
        });
      }
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [mode, isDark, interactivePiles]);

  if (mode === 'off') return null;

  const bulbCount = 26;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden select-none"
      style={{ contain: 'strict' }}
      aria-hidden="true"
    >
      {/* Lightweight Glacial Top Rim Accent (avoids expensive full-viewport inset box-shadow repaints) */}
      <div
        className="absolute top-0 left-0 right-0 h-14"
        style={{
          background: isDark
            ? 'linear-gradient(180deg, rgba(254, 243, 199, 0.09) 0%, rgba(254, 243, 199, 0) 100%)'
            : 'linear-gradient(180deg, rgba(254, 243, 199, 0.24) 0%, rgba(254, 243, 199, 0) 100%)',
        }}
      />

      {/* Crystalline Corner Frost Accents */}
      <CornerFrostSvg className="absolute top-0 left-0 w-24 h-24 sm:w-28 sm:h-28" isDark={isDark} />
      <CornerFrostSvg className="absolute top-0 right-0 w-24 h-24 sm:w-28 sm:h-28 -scale-x-100" isDark={isDark} />
      <CornerFrostSvg className="absolute bottom-0 left-0 w-20 h-20 sm:w-24 sm:h-24 -scale-y-100 opacity-75" isDark={isDark} />
      <CornerFrostSvg className="absolute bottom-0 right-0 w-20 h-20 sm:w-24 sm:h-24 -scale-x-100 -scale-y-100 opacity-75" isDark={isDark} />

      {/* Festive Christmas String Lights Along Top Border */}
      {mode === 'festive' && (
        <div className="absolute top-0 left-0 right-0 h-4 flex items-start justify-around px-3">
          <div
            className="absolute top-[1px] left-0 right-0 h-[1px]"
            style={{
              background: isDark
                ? 'linear-gradient(90deg, rgba(168, 162, 158,0.12), rgba(168, 162, 158,0.35), rgba(168, 162, 158,0.12))'
                : 'linear-gradient(90deg, rgba(120, 113, 108,0.12), rgba(120, 113, 108,0.32), rgba(120, 113, 108,0.12))',
            }}
          />
          {Array.from({ length: bulbCount }).map((_, idx) => {
            const bulb = GARLAND_BULB_COLORS[idx % GARLAND_BULB_COLORS.length];
            const delay = `${(idx % 5) * 0.45}s`;
            const drop = idx % 2 === 0 ? 3 : 5;
            return (
              <span
                key={idx}
                className="relative flex flex-col items-center meridian-twinkle-bulb"
                style={{
                  animationDelay: delay,
                  marginTop: `${drop}px`,
                }}
              >
                <span
                  className="w-[2px] h-[2px] rounded-t-sm"
                  style={{ backgroundColor: isDark ? '#78716c' : '#57534e' }}
                />
                <span
                  className="w-[5px] h-[7px] rounded-full"
                  style={{
                    backgroundColor: bulb.fill,
                    boxShadow: `0 0 8px 1.5px ${bulb.glow}`,
                  }}
                />
              </span>
            );
          })}
        </div>
      )}

      {/* Animated 3-Layer Snowfall + Interactive Trail + Accumulating Snowbank */}
      <canvas
        ref={canvasRef}
        className="block w-full h-full"
        style={{ willChange: 'transform', transform: 'translateZ(0)' }}
      />
    </div>
  );
};
