import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { type WinterEffectMode } from './WinterEffectsLayer';
import { BrandMark } from './BrandMark';
import { formatCompactVolume, formatPrice, getInstrumentBySymbol } from '../data/instruments';
import { marketAdapter } from '../data/marketAdapter';
import { firebaseProjectId, type User as FirebaseUser } from '../firebase';
import { calculateEMA } from '../utils/indicators';
import { OHLCVBar, Timeframe } from '../types/market';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface LoginScreenProps {
  effectiveMode: 'light' | 'dark';
  authBusy?: boolean;
  authError?: string | null;
  authNotice?: string | null;
  pendingVerificationUser?: FirebaseUser | null;
  canReturnToGuest?: boolean;
  winterMode?: WinterEffectMode;
  onSignInGoogle: () => void;
  onSignInRedirectFallback?: () => void;
  onSignInEmail?: (email: string, password: string) => Promise<void> | void;
  onRegisterEmail?: (displayName: string, email: string, password: string) => Promise<void> | void;
  onResetPassword?: (email: string) => Promise<void> | void;
  onResendVerification?: () => Promise<void> | void;
  onCheckVerification?: () => Promise<void> | void;
  onSignOut?: () => Promise<void> | void;
  onClearAuthFeedback?: () => void;
  onContinueGuest: () => void;
  onToggleTheme: () => void;
  onToggleWinterMode?: () => void;
}

interface TickerSnapshot {
  symbol: string;
  label: string;
  price: number;
  changePercent: number;
  precision: number;
}

type AccountAuthMode = 'signin' | 'signup' | 'reset';

const PREVIEW_ASSETS: Array<{ symbol: string; label: string }> = [
  { symbol: 'BTC', label: 'BTC' },
  { symbol: 'ETH', label: 'ETH' },
  { symbol: 'SOL', label: 'SOL' },
  { symbol: 'AAPL', label: 'AAPL' },
];

const TICKER_COINS: Array<{ symbol: string; label: string }> = [
  { symbol: 'BTC', label: 'BTC' },
  { symbol: 'ETH', label: 'ETH' },
  { symbol: 'SOL', label: 'SOL' },
];

const PREVIEW_TIMEFRAMES: Timeframe[] = ['15m', '1h', '1D'];

const GoogleGLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#c2410c"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

function formatAxisLabel(unixSec: number, tf: Timeframe): string {
  const date = new Date(unixSec * 1000);
  if (tf === '1D') {
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  effectiveMode,
  authBusy = false,
  authError = null,
  authNotice = null,
  pendingVerificationUser = null,
  canReturnToGuest = false,
  onSignInGoogle,
  onSignInRedirectFallback,
  onSignInEmail,
  onRegisterEmail,
  onResetPassword,
  onResendVerification,
  onCheckVerification,
  onSignOut,
  onClearAuthFeedback,
  onContinueGuest,
  onToggleTheme,
}) => {
  const isDark = effectiveMode === 'dark';
  const [authTab, setAuthTab] = useState<'account' | 'guest'>('account');
  const [accountMode, setAccountMode] = useState<AccountAuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [showHelpBanner, setShowHelpBanner] = useState(false);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const previewSwipe = useSwipeDownToClose({
    onClose: () => setMobilePreviewOpen(false),
    enabled: mobilePreviewOpen,
  });

  const [previewSymbol, setPreviewSymbol] = useState<string>('BTC');
  const [previewTf, setPreviewTf] = useState<Timeframe>('1h');
  const [bars, setBars] = useState<OHLCVBar[]>([]);
  const [providerName, setProviderName] = useState<string>('Live market feed');
  const [loadingBars, setLoadingBars] = useState<boolean>(true);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [showEma, setShowEma] = useState<boolean>(true);
  const [showAlertLine, setShowAlertLine] = useState<boolean>(false);
  const [customAlertPrice, setCustomAlertPrice] = useState<number | null>(null);
  const [previewQuotePct, setPreviewQuotePct] = useState<number | null>(null);

  const [tickers, setTickers] = useState<TickerSnapshot[]>(() =>
    TICKER_COINS.map((c) => {
      const ci = getInstrumentBySymbol(c.symbol);
      return {
        symbol: c.symbol,
        label: c.label,
        price: 0,
        changePercent: 0,
        precision: ci.precision,
      };
    })
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const inst = useMemo(() => getInstrumentBySymbol(previewSymbol), [previewSymbol]);

  const switchAccountMode = (next: AccountAuthMode) => {
    setAccountMode(next);
    setLocalError(null);
    onClearAuthFeedback?.();
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingBars(true);
    setHoverIndex(null);
    setCustomAlertPrice(null);

    marketAdapter
      .getHistoricalOHLCV(previewSymbol, previewTf, { count: 44 })
      .then((res) => {
        if (cancelled) return;
        const slice = res.bars.slice(-36);
        setBars(slice);
        setProviderName(res.providerName);
        const daily = marketAdapter.getDailyQuote(previewSymbol);
        if (daily.last > 0 && daily.prevClose > 0 && Number.isFinite(daily.changePercent)) {
          setPreviewQuotePct(daily.changePercent);
        } else {
          setPreviewQuotePct(null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setBars([]);
        setPreviewQuotePct(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingBars(false);
      });

    return () => {
      cancelled = true;
    };
  }, [previewSymbol, previewTf]);

  useEffect(() => {
    let cancelled = false;
    const syncTickersFromQuotes = () => {
      if (cancelled) return;
      setTickers((prev) =>
        prev.map((item) => {
          const ci = getInstrumentBySymbol(item.symbol);
          const q = marketAdapter.getDailyQuote(item.symbol);
          if (q.last > 0) {
            return {
              symbol: item.symbol,
              label: item.label,
              price: q.last,
              changePercent: Number.isFinite(q.changePercent) ? q.changePercent : item.changePercent,
              precision: ci.precision,
            };
          }
          return item;
        })
      );
    };

    const loadTickers = async () => {
      void marketAdapter.ensureProviderInstruments();
      const results = await Promise.all(
        TICKER_COINS.map(async (c) => {
          const ci = getInstrumentBySymbol(c.symbol);
          try {
            const res = await marketAdapter.getHistoricalOHLCV(c.symbol, '1D', { count: 5 });
            const quote = marketAdapter.getQuoteFromBars(c.symbol, res.bars, res.source);
            return {
              symbol: c.symbol,
              label: c.label,
              price: quote.last > 0 ? quote.last : 0,
              changePercent: Number.isFinite(quote.changePercent) ? quote.changePercent : 0,
              precision: ci.precision,
            };
          } catch {
            const fallback = marketAdapter.getDailyQuote(c.symbol);
            return {
              symbol: c.symbol,
              label: c.label,
              price: fallback.last > 0 ? fallback.last : 0,
              changePercent: Number.isFinite(fallback.changePercent) ? fallback.changePercent : 0,
              precision: ci.precision,
            };
          }
        })
      );
      if (!cancelled) {
        setTickers(results);
      }
    };

    void loadTickers();
    const unsub = marketAdapter.subscribeWatchlistPrices(
      () => {
        syncTickersFromQuotes();
        const latestDaily = marketAdapter.getDailyQuote(previewSymbol);
        if (latestDaily.last > 0 && latestDaily.prevClose > 0) {
          setPreviewQuotePct(latestDaily.changePercent);
        }
      },
      TICKER_COINS.map((c) => c.symbol)
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [previewSymbol]);

  const emaPoints = useMemo(() => {
    if (!showEma || bars.length < 5) return [];
    const pts = calculateEMA(bars, Math.min(20, Math.max(5, Math.floor(bars.length / 2))));
    const byTime = new Map(pts.map((p) => [p.time, p.value]));
    return bars.map((b) => byTime.get(b.time) ?? null);
  }, [bars, showEma]);

  const chartGeometry = useMemo(() => {
    if (bars.length === 0) {
      return {
        minPrice: 0,
        maxPrice: 1,
        range: 1,
        maxVolume: 1,
        gridPrices: [] as number[],
      };
    }
    let low = Infinity;
    let high = -Infinity;
    let maxVolume = 0;
    for (const b of bars) {
      if (b.low < low) low = b.low;
      if (b.high > high) high = b.high;
      if (Number.isFinite(b.volume) && b.volume > maxVolume) maxVolume = b.volume;
    }
    if (showAlertLine && customAlertPrice && Number.isFinite(customAlertPrice)) {
      if (customAlertPrice < low) low = customAlertPrice;
      if (customAlertPrice > high) high = customAlertPrice;
    }
    const pad = (high - low) * 0.14 || high * 0.005 || 1;
    const minPrice = low - pad;
    const maxPrice = high + pad;
    const range = Math.max(maxPrice - minPrice, 1e-8);
    const gridPrices = [
      minPrice + range * 0.25,
      minPrice + range * 0.5,
      minPrice + range * 0.75,
    ];
    return {
      minPrice,
      maxPrice,
      range,
      maxVolume: maxVolume > 0 ? maxVolume : 1,
      gridPrices,
    };
  }, [bars, showAlertLine, customAlertPrice]);

  const activeBar = useMemo(() => {
    if (bars.length === 0) return null;
    if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < bars.length) {
      return bars[hoverIndex];
    }
    return bars[bars.length - 1];
  }, [bars, hoverIndex]);

  const firstBar = bars.length > 0 ? bars[0] : null;
  const latestBar = bars.length > 0 ? bars[bars.length - 1] : null;
  const displayClose = activeBar?.close ?? 0;
  const refOpen = firstBar?.open ?? displayClose;
  const windowPctChange = refOpen > 0 ? ((displayClose - refOpen) / refOpen) * 100 : 0;
  const pctChange =
    hoverIndex === null && previewQuotePct !== null ? previewQuotePct : windowPctChange;
  const pctLabel =
    hoverIndex === null && previewQuotePct !== null
      ? '24h'
      : hoverIndex !== null
        ? 'Bar'
        : `${bars.length} bars`;
  const isPositive = pctChange >= 0;

  const activeAlertPrice = useMemo(() => {
    if (!showAlertLine || !latestBar) return null;
    if (customAlertPrice && Number.isFinite(customAlertPrice)) return customAlertPrice;
    return latestBar.close * 1.003;
  }, [showAlertLine, customAlertPrice, latestBar]);

  const svgWidth = 560;
  const svgHeight = 212;
  const padLeft = 10;
  const padRight = 64;
  const padTop = 12;
  const padBottom = 26;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const pricePlotH = plotH * 0.8;
  const volumeBaseY = padTop + plotH;
  const volumeMaxH = plotH * 0.18;

  const priceToY = (p: number) =>
    padTop + pricePlotH - ((p - chartGeometry.minPrice) / chartGeometry.range) * pricePlotH;

  const indexToX = (idx: number) => {
    if (bars.length <= 1) return padLeft + plotW / 2;
    const step = plotW / bars.length;
    return padLeft + idx * step + step / 2;
  };

  const emaPath = useMemo(() => {
    if (!showEma || emaPoints.length === 0) return '';
    let d = '';
    emaPoints.forEach((val, idx) => {
      if (val === null) return;
      const x = indexToX(idx).toFixed(1);
      const y = priceToY(val).toFixed(1);
      d += d ? ` L ${x} ${y}` : `M ${x} ${y}`;
    });
    return d;
  }, [showEma, emaPoints, bars.length, chartGeometry]);

  const xAxisTicks = useMemo(() => {
    if (bars.length === 0) return [];
    const indices =
      bars.length >= 6
        ? [0, Math.floor((bars.length - 1) / 2), bars.length - 1]
        : [0, bars.length - 1];
    return Array.from(new Set(indices)).map((idx) => ({
      idx,
      x: indexToX(idx),
      label: formatAxisLabel(bars[idx].time, previewTf),
    }));
  }, [bars, previewTf]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current || bars.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * svgWidth;
    const clampedX = Math.max(padLeft, Math.min(padLeft + plotW, relX));
    const step = plotW / bars.length;
    const idx = Math.min(bars.length - 1, Math.max(0, Math.floor((clampedX - padLeft) / step)));
    setHoverIndex(idx);
  };

  const handleChartClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || bars.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relY = ((e.clientY - rect.top) / rect.height) * svgHeight;
    const clampedY = Math.max(padTop, Math.min(padTop + pricePlotH, relY));
    const ratio = (padTop + pricePlotH - clampedY) / pricePlotH;
    const clickedPrice = chartGeometry.minPrice + ratio * chartGeometry.range;
    setShowAlertLine(true);
    setCustomAlertPrice(clickedPrice);
  };

  const effectiveError = localError || authError;
  const currentHostname =
    typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : '';
  const isUnauthorizedDomainError = Boolean(
    effectiveError && /not authorized|unauthorized-domain/i.test(effectiveError)
  );
  const isPopupBlockedError = Boolean(effectiveError && /popup/i.test(effectiveError));

  const handleCopyHostname = () => {
    if (!currentHostname) return;
    navigator.clipboard?.writeText(currentHostname).catch(() => {});
    setCopiedDomain(true);
    window.setTimeout(() => setCopiedDomain(false), 2000);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearAuthFeedback?.();

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Enter a valid email address.');
      return;
    }

    if (accountMode === 'reset') {
      await onResetPassword?.(cleanEmail);
      return;
    }

    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    if (accountMode === 'signup') {
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      await onRegisterEmail?.(fullName.trim(), cleanEmail, password);
      return;
    }

    await onSignInEmail?.(cleanEmail, password);
  };

  const renderInteractiveChart = () => (
    <div
      className="rounded-xl border overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-color)',
      }}
    >
      {/* Chart Controls Row */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b"
        style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
      >
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <div
            className="flex items-center gap-0.5 p-0.5 rounded-md border"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
            role="group"
            aria-label="Preview instrument"
          >
            {PREVIEW_ASSETS.map((asset) => {
              const active = previewSymbol === asset.symbol;
              return (
                <button
                  key={asset.symbol}
                  type="button"
                  onClick={() => setPreviewSymbol(asset.symbol)}
                  className="h-6 px-2 rounded text-xs font-semibold transition-colors whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'var(--bg-panel)' : 'transparent',
                    color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {asset.label}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-0.5 p-0.5 rounded-md border"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
            role="group"
            aria-label="Preview timeframe"
          >
            {PREVIEW_TIMEFRAMES.map((tf) => {
              const active = previewTf === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setPreviewTf(tf)}
                  className="h-6 px-2 rounded text-xs font-mono-tabular font-medium transition-colors whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                    color: active ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  {tf}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowEma((v) => !v)}
            className="h-6 px-2 rounded border text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
            style={{
              borderColor: showEma ? 'var(--accent-primary)' : 'var(--border-color)',
              backgroundColor: showEma ? 'var(--accent-soft)' : 'transparent',
              color: showEma ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
            aria-pressed={showEma}
          >
            <Activity className="w-3 h-3" />
            <span>EMA 20</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAlertLine((v) => !v)}
            className="h-6 px-2 rounded border text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
            style={{
              borderColor: showAlertLine ? 'var(--accent-primary)' : 'var(--border-color)',
              backgroundColor: showAlertLine ? 'var(--accent-soft)' : 'transparent',
              color: showAlertLine ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
            aria-pressed={showAlertLine}
          >
            <Bell className="w-3 h-3" />
            <span>Alert</span>
          </button>
        </div>
      </div>

      {/* Live Quote + OHLC Readout */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-3.5 pt-2.5 pb-1.5">
        <div className="flex items-baseline gap-2.5">
          <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            {inst.name}
          </span>
          <span className="text-base font-mono-tabular font-semibold" style={{ color: 'var(--text-primary)' }}>
            {activeBar ? formatPrice(displayClose, inst.precision) : '—'}
          </span>
          {activeBar && (
            <span
              className="text-xs font-mono-tabular font-semibold"
              style={{ color: isPositive ? 'var(--bullish)' : 'var(--bearish)' }}
            >
              {isPositive ? '+' : ''}
              {pctChange.toFixed(2)}%{' '}
              <span className="text-[10px] font-normal" style={{ color: 'var(--text-muted)' }}>
                ({pctLabel})
              </span>
            </span>
          )}
        </div>
        {activeBar && (
          <div
            className="flex items-center gap-2.5 text-[11px] font-mono-tabular"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>O {formatPrice(activeBar.open, inst.precision)}</span>
            <span style={{ color: 'var(--bullish)' }}>H {formatPrice(activeBar.high, inst.precision)}</span>
            <span style={{ color: 'var(--bearish)' }}>L {formatPrice(activeBar.low, inst.precision)}</span>
            <span>C {formatPrice(activeBar.close, inst.precision)}</span>
            {activeBar.volume > 0 && <span>V {formatCompactVolume(activeBar.volume)}</span>}
          </div>
        )}
      </div>

      {/* Live Candlestick Plot */}
      <div
        className="relative w-full"
        style={{
          backgroundColor: 'var(--bg-chart)',
          minHeight: '212px',
        }}
      >
        {loadingBars ? (
          <div
            className="h-[212px] flex items-center justify-center gap-2 text-xs"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent-primary)' }} />
            <span>Loading {previewSymbol} market data</span>
          </div>
        ) : bars.length === 0 ? (
          <div
            className="h-[212px] flex items-center justify-center text-xs px-4 text-center"
            style={{ color: 'var(--text-muted)' }}
          >
            Live preview unavailable right now. Open the terminal to connect directly.
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-[212px] block cursor-crosshair touch-none"
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerMove}
            onPointerLeave={() => setHoverIndex(null)}
            onClick={handleChartClick}
            role="img"
            aria-label={`${inst.name} ${previewTf} candlestick chart`}
          >
            {chartGeometry.gridPrices.map((gp, i) => {
              const y = priceToY(gp);
              return (
                <g key={i}>
                  <line
                    x1={padLeft}
                    x2={padLeft + plotW}
                    y1={y}
                    y2={y}
                    stroke="var(--gridline)"
                    strokeWidth={1}
                  />
                  <text
                    x={padLeft + plotW + 6}
                    y={y + 3}
                    fill="var(--text-muted)"
                    fontSize="9.5"
                    fontFamily="var(--font-mono)"
                  >
                    {formatPrice(gp, inst.precision)}
                  </text>
                </g>
              );
            })}

            {bars.map((bar, idx) => {
              const x = indexToX(idx);
              const step = plotW / bars.length;
              const bodyW = Math.max(3, Math.min(8, step * 0.62));
              const bull = bar.close >= bar.open;
              const color = bull ? 'var(--bullish)' : 'var(--bearish)';
              const yHigh = priceToY(bar.high);
              const yLow = priceToY(bar.low);
              const yOpen = priceToY(bar.open);
              const yClose = priceToY(bar.close);
              const topY = Math.min(yOpen, yClose);
              const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
              const isHovered = hoverIndex === idx;
              const volH =
                bar.volume > 0
                  ? Math.max(2, (bar.volume / chartGeometry.maxVolume) * volumeMaxH)
                  : 0;

              return (
                <g key={bar.time} opacity={hoverIndex !== null && !isHovered ? 0.65 : 1}>
                  {volH > 0 && (
                    <rect
                      x={x - bodyW / 2}
                      y={volumeBaseY - volH}
                      width={bodyW}
                      height={volH}
                      fill={color}
                      opacity={0.28}
                      rx={0.5}
                    />
                  )}
                  <line
                    x1={x}
                    x2={x}
                    y1={yHigh}
                    y2={yLow}
                    stroke={color}
                    strokeWidth={isHovered ? 1.8 : 1.2}
                  />
                  <rect
                    x={x - bodyW / 2}
                    y={topY}
                    width={bodyW}
                    height={bodyH}
                    fill={color}
                    rx={0.75}
                  />
                </g>
              );
            })}

            {showEma && emaPath && (
              <path
                d={emaPath}
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth={1.6}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {/* Time Axis Baseline + Labels */}
            <line
              x1={padLeft}
              x2={padLeft + plotW}
              y1={volumeBaseY}
              y2={volumeBaseY}
              stroke="var(--gridline)"
              strokeWidth={1}
            />
            {xAxisTicks.map((tick) => (
              <text
                key={tick.idx}
                x={tick.x}
                y={svgHeight - 6}
                textAnchor={
                  tick.idx === 0 ? 'start' : tick.idx === bars.length - 1 ? 'end' : 'middle'
                }
                fill="var(--text-muted)"
                fontSize="9"
                fontFamily="var(--font-mono)"
              >
                {tick.label}
              </text>
            ))}

            {activeAlertPrice !== null && (
              <g>
                <line
                  x1={padLeft}
                  x2={padLeft + plotW}
                  y1={priceToY(activeAlertPrice)}
                  y2={priceToY(activeAlertPrice)}
                  stroke="var(--accent-primary)"
                  strokeWidth={1.2}
                  strokeDasharray="4 3"
                />
                <rect
                  x={padLeft + plotW + 3}
                  y={priceToY(activeAlertPrice) - 8}
                  width={58}
                  height={16}
                  rx={3}
                  fill="var(--accent-primary)"
                />
                <text
                  x={padLeft + plotW + 6}
                  y={priceToY(activeAlertPrice) + 3}
                  fill="#ffffff"
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="var(--font-mono)"
                >
                  {formatPrice(activeAlertPrice, inst.precision)}
                </text>
              </g>
            )}

            {hoverIndex !== null && activeBar && (
              <g pointerEvents="none">
                <line
                  x1={indexToX(hoverIndex)}
                  x2={indexToX(hoverIndex)}
                  y1={padTop}
                  y2={volumeBaseY}
                  stroke="var(--crosshair)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <line
                  x1={padLeft}
                  x2={padLeft + plotW}
                  y1={priceToY(activeBar.close)}
                  y2={priceToY(activeBar.close)}
                  stroke="var(--crosshair)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <rect
                  x={padLeft + plotW + 3}
                  y={priceToY(activeBar.close) - 8}
                  width={58}
                  height={16}
                  rx={3}
                  fill="var(--text-primary)"
                />
                <text
                  x={padLeft + plotW + 6}
                  y={priceToY(activeBar.close) + 3}
                  fill="var(--bg-chart)"
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="var(--font-mono)"
                >
                  {formatPrice(activeBar.close, inst.precision)}
                </text>
              </g>
            )}
          </svg>
        )}
      </div>

      {/* Footer Metadata + Live Strip */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-t text-[11px]"
        style={{
          borderColor: 'var(--border-color)',
          backgroundColor: 'var(--bg-sidebar)',
          color: 'var(--text-muted)',
        }}
      >
        <span>Move across candles to inspect OHLC, or click chart to place a price alert line</span>
        <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
          {providerName}
        </span>
      </div>
    </div>
  );

  const renderFeedbackBanners = () => (
    <>
      {authNotice && (
        <div
          role="status"
          className="flex items-start gap-2 p-3 rounded-lg border text-xs leading-relaxed"
          style={{
            borderColor: 'var(--bullish)',
            backgroundColor: 'var(--bullish-soft)',
            color: 'var(--bullish)',
          }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{authNotice}</span>
        </div>
      )}

      {effectiveError && (
        <div
          role="alert"
          className="flex flex-col gap-2.5 p-3 rounded-lg border text-xs leading-relaxed"
          style={{
            borderColor: 'var(--bearish)',
            backgroundColor: 'var(--bearish-soft)',
            color: 'var(--bearish)',
          }}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{effectiveError}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pl-6">
            {isUnauthorizedDomainError && currentHostname && (
              <>
                <button
                  type="button"
                  onClick={handleCopyHostname}
                  className="h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg-panel)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Copy className="w-3 h-3" />
                  <span>{copiedDomain ? 'Copied domain' : 'Copy domain'}</span>
                </button>
                {firebaseProjectId && (
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`}
                    target="_blank"
                    rel="noreferrer"
                    className="h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg-panel)',
                      color: 'var(--accent-primary)',
                    }}
                  >
                    <span>Firebase Auth Settings</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </>
            )}
            {isPopupBlockedError && onSignInRedirectFallback && (
              <button
                type="button"
                onClick={onSignInRedirectFallback}
                disabled={authBusy}
                className="h-7 px-2.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap"
                style={{
                  borderColor: 'var(--accent-primary)',
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-primary)',
                }}
              >
                Try redirect sign-in
              </button>
            )}
            <button
              type="button"
              onClick={onContinueGuest}
              className="h-7 px-2.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--bg-panel)',
                color: 'var(--text-primary)',
              }}
            >
              Continue as guest
            </button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div
      className="min-h-dvh w-full flex flex-col justify-between overflow-x-clip overflow-y-auto pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Top Bar */}
      <header
        className="w-full border-b shrink-0"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
      >
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-13 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <BrandMark className="w-6 h-6 shrink-0" />
            <span className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Meridian Chart
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canReturnToGuest && (
              <button
                type="button"
                onClick={onContinueGuest}
                className="meridian-pressable h-8 px-3 rounded-md border text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
                style={{
                  borderColor: 'var(--border-color)',
                  backgroundColor: 'var(--bg-panel)',
                  color: 'var(--text-primary)',
                }}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to charts</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowHelpBanner((v) => !v)}
              className="meridian-pressable h-8 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
              style={{
                borderColor: showHelpBanner ? 'var(--accent-primary)' : 'var(--border-color)',
                backgroundColor: showHelpBanner ? 'var(--accent-soft)' : 'var(--bg-panel)',
                color: showHelpBanner ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sync info</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="meridian-pressable h-8 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-panel)',
                color: 'var(--text-primary)',
              }}
              aria-label="Toggle light or dark theme"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Optional Sync Disclosure */}
      {showHelpBanner && (
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4">
          <div
            className="rounded-lg border px-4 py-3 flex items-start justify-between gap-4 text-xs leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-secondary)',
            }}
          >
            <div>
              <strong style={{ color: 'var(--text-primary)' }}>Cloud account vs. guest session: </strong>
              Sign in with Email/Password or Google to store watchlists, multi-pane layouts, drawings, alerts, and your paper trading journal across devices. Email/Password accounts require one-click inbox verification before cloud sync begins. Guest mode runs immediately in local browser storage.
            </div>
            <button
              type="button"
              onClick={() => setShowHelpBanner(false)}
              className="p-1 rounded hover:bg-[var(--bg-surface-hover)] shrink-0"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Close sync info"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Split Content */}
      <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex-1 flex flex-col justify-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start lg:items-center">
          {/* Left Column: Product Headline + Live Interactive Chart */}
          <section className="lg:col-span-7 flex flex-col gap-5 min-w-0">
            <div className="flex flex-col gap-2">
              <h1
                className="text-2xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.12] max-w-xl"
                style={{ textWrap: 'balance', overflowWrap: 'break-word', color: 'var(--text-primary)' }}
              >
                Multi-asset charts, synced across devices.
              </h1>
              <p
                className="text-sm sm:text-[15px] leading-relaxed max-w-lg"
                style={{ color: 'var(--text-secondary)' }}
              >
                Live crypto, equities, and forex feeds with technical studies, chart drawings, price alerts, and paper execution.
              </p>
            </div>

            {/* Desktop Live Chart */}
            <div className="hidden lg:block">{renderInteractiveChart()}</div>

            {/* Live Market Ticker Row */}
            <div
              className="grid grid-cols-3 gap-px rounded-lg border overflow-hidden"
              style={{ backgroundColor: 'var(--border-color)', borderColor: 'var(--border-color)' }}
            >
              {tickers.map((t) => {
                const hasPrice = t.price > 0;
                const pos = t.changePercent >= 0;
                const selected = previewSymbol === t.symbol;
                return (
                  <button
                    key={t.symbol}
                    type="button"
                    onClick={() => {
                      setPreviewSymbol(t.symbol);
                      if (window.innerWidth < 1024) setMobilePreviewOpen(true);
                    }}
                    className="px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                    style={{
                      backgroundColor: selected ? 'var(--bg-surface)' : 'var(--bg-panel)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {t.label}
                      </span>
                      <span
                        className="text-[11px] font-mono-tabular font-medium"
                        style={{
                          color: !hasPrice
                            ? 'var(--text-muted)'
                            : pos
                              ? 'var(--bullish)'
                              : 'var(--bearish)',
                        }}
                      >
                        {hasPrice ? `${pos ? '+' : ''}${t.changePercent.toFixed(2)}%` : '—'}
                      </span>
                    </div>
                    <div
                      className="text-sm font-mono-tabular font-semibold mt-0.5 truncate"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {hasPrice ? `$${formatPrice(t.price, t.precision)}` : '—'}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right Column: Authentication / Verification Panel */}
          <section
            className="lg:col-span-5 rounded-xl border p-5 sm:p-6 flex flex-col gap-4 min-w-0"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
            }}
          >
            {pendingVerificationUser ? (
              <div className="flex flex-col gap-4">
                <div className="flex items-start gap-3">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                  >
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      className="text-lg font-semibold tracking-[-0.015em]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      Verify your email
                    </h2>
                    <p className="text-xs leading-relaxed mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      Confirm{' '}
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {pendingVerificationUser.email || 'your email address'}
                      </span>{' '}
                      to unlock cloud workspace sync and session tracking.
                    </p>
                  </div>
                </div>

                {renderFeedbackBanners()}

                <div
                  className="rounded-lg border px-3.5 py-3 text-xs leading-relaxed flex flex-col gap-1.5"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-app)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span>1. Open the verification email sent to your inbox.</span>
                  <span>2. Click the confirmation link inside the message.</span>
                  <span>3. Return here and press Verify &amp; continue.</span>
                </div>

                <button
                  type="button"
                  onClick={() => void onCheckVerification?.()}
                  disabled={authBusy}
                  className="meridian-pill-active meridian-pressable min-h-[44px] w-full px-4 rounded-full font-semibold text-sm text-white flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap"
                >
                  {authBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>{authBusy ? 'Checking verification...' : "I've verified my email"}</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void onResendVerification?.()}
                    disabled={authBusy}
                    className="meridian-pressable min-h-[40px] px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-60 whitespace-nowrap"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-app)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Resend link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onSignOut?.()}
                    disabled={authBusy}
                    className="meridian-pressable min-h-[40px] px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-60 whitespace-nowrap"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-app)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onContinueGuest}
                  disabled={authBusy}
                  className="text-xs font-medium text-center hover:underline pt-1"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Continue in local guest mode while waiting
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-1">
                  <h2
                    className="text-lg font-semibold tracking-[-0.015em]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Open your workspace
                  </h2>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Sign in to sync watchlists, layouts, drawings, and your paper trading journal.
                  </p>
                </div>

                {/* Top Mode Switch: Cloud Account vs Guest */}
                <div
                  className="grid grid-cols-2 gap-1 p-1 rounded-lg border"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                  role="tablist"
                  aria-label="Workspace access mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'account'}
                    onClick={() => setAuthTab('account')}
                    className="h-9 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: authTab === 'account' ? 'var(--bg-panel)' : 'transparent',
                      color: authTab === 'account' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <User className="w-3.5 h-3.5 shrink-0" />
                    <span>Cloud account</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'guest'}
                    onClick={() => setAuthTab('guest')}
                    className="h-9 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: authTab === 'guest' ? 'var(--bg-panel)' : 'transparent',
                      color: authTab === 'guest' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>Guest session</span>
                  </button>
                </div>

                {renderFeedbackBanners()}

                {authTab === 'account' ? (
                  <div className="flex flex-col gap-3.5">
                    {/* Sub-mode Toggle: Sign In / Create Account */}
                    {accountMode !== 'reset' ? (
                      <div
                        className="grid grid-cols-2 gap-1 p-1 rounded-lg border"
                        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                        role="tablist"
                        aria-label="Account action"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={accountMode === 'signin'}
                          onClick={() => switchAccountMode('signin')}
                          className="h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap"
                          style={{
                            backgroundColor:
                              accountMode === 'signin' ? 'var(--bg-panel)' : 'transparent',
                            color:
                              accountMode === 'signin'
                                ? 'var(--accent-primary)'
                                : 'var(--text-secondary)',
                          }}
                        >
                          Sign in
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={accountMode === 'signup'}
                          onClick={() => switchAccountMode('signup')}
                          className="h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap"
                          style={{
                            backgroundColor:
                              accountMode === 'signup' ? 'var(--bg-panel)' : 'transparent',
                            color:
                              accountMode === 'signup'
                                ? 'var(--accent-primary)'
                                : 'var(--text-secondary)',
                          }}
                        >
                          Create account
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                          Reset password
                        </span>
                        <button
                          type="button"
                          onClick={() => switchAccountMode('signin')}
                          className="text-xs font-medium hover:underline"
                          style={{ color: 'var(--accent-primary)' }}
                        >
                          Back to sign in
                        </button>
                      </div>
                    )}

                    {/* Email / Password Form */}
                    <form onSubmit={handleFormSubmit} className="flex flex-col gap-3" noValidate>
                      {accountMode === 'signup' && (
                        <label className="flex flex-col gap-1">
                          <span
                            className="text-[11px] font-medium"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Display name
                          </span>
                          <input
                            type="text"
                            autoComplete="name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Alex Mercer"
                            disabled={authBusy}
                            className="h-10 px-3 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                            style={{
                              backgroundColor: 'var(--bg-app)',
                              borderColor: 'var(--border-color)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </label>
                      )}

                      <label className="flex flex-col gap-1">
                        <span
                          className="text-[11px] font-medium"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Email address
                        </span>
                        <input
                          type="email"
                          autoComplete="email"
                          required
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (localError) setLocalError(null);
                          }}
                          placeholder="trader@desk.com"
                          disabled={authBusy}
                          className="h-10 px-3 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                          style={{
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--border-color)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </label>

                      {accountMode !== 'reset' && (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between">
                            <span
                              className="text-[11px] font-medium"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              Password
                            </span>
                            {accountMode === 'signin' && (
                              <button
                                type="button"
                                onClick={() => switchAccountMode('reset')}
                                className="text-[11px] font-medium hover:underline"
                                style={{ color: 'var(--accent-primary)' }}
                              >
                                Forgot password?
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              autoComplete={
                                accountMode === 'signup' ? 'new-password' : 'current-password'
                              }
                              required
                              value={password}
                              onChange={(e) => {
                                setPassword(e.target.value);
                                if (localError) setLocalError(null);
                              }}
                              placeholder="Minimum 6 characters"
                              disabled={authBusy}
                              className="w-full h-10 pl-3 pr-10 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                              style={{
                                backgroundColor: 'var(--bg-app)',
                                borderColor: 'var(--border-color)',
                                color: 'var(--text-primary)',
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              className="absolute inset-y-0 right-0 px-3 flex items-center justify-center"
                              style={{ color: 'var(--text-muted)' }}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                            >
                              {showPassword ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {accountMode === 'signup' && (
                        <label className="flex flex-col gap-1">
                          <span
                            className="text-[11px] font-medium"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Confirm password
                          </span>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                            value={confirmPassword}
                            onChange={(e) => {
                              setConfirmPassword(e.target.value);
                              if (localError) setLocalError(null);
                            }}
                            placeholder="Re-enter password"
                            disabled={authBusy}
                            className="h-10 px-3 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                            style={{
                              backgroundColor: 'var(--bg-app)',
                              borderColor: 'var(--border-color)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </label>
                      )}

                      <button
                        type="submit"
                        disabled={authBusy}
                        className="meridian-pill-active meridian-pressable min-h-[44px] w-full px-4 rounded-full font-semibold text-sm text-white flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap mt-0.5"
                      >
                        {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>
                          {authBusy
                            ? accountMode === 'signup'
                              ? 'Creating account...'
                              : accountMode === 'reset'
                                ? 'Sending link...'
                                : 'Signing in...'
                            : accountMode === 'signup'
                              ? 'Create account'
                              : accountMode === 'reset'
                                ? 'Send reset link'
                                : 'Sign in'}
                        </span>
                      </button>
                    </form>

                    {/* Divider */}
                    <div className="flex items-center gap-3">
                      <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-color)' }} />
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        or
                      </span>
                      <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-color)' }} />
                    </div>

                    <button
                      type="button"
                      onClick={onSignInGoogle}
                      disabled={authBusy}
                      className="meridian-pressable min-h-[42px] w-full px-4 rounded-full border font-semibold text-xs flex items-center justify-center gap-2.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-60 whitespace-nowrap"
                      style={{
                        borderColor: 'var(--border-strong)',
                        backgroundColor: 'var(--bg-app)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <GoogleGLogo className="w-4 h-4 shrink-0" />
                      <span>Continue with Google</span>
                    </button>

                    <button
                      type="button"
                      onClick={onContinueGuest}
                      disabled={authBusy}
                      className="meridian-pressable min-h-[38px] w-full px-4 rounded-full text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>Continue as guest</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="divide-y text-xs" style={{ borderColor: 'var(--border-color)' }}>
                      {[
                        { title: 'Full multi-pane charting & indicators', meta: 'Immediate access' },
                        { title: 'Live crypto, FX, index & equity feeds', meta: 'No account needed' },
                        { title: 'Local drawings, alerts & paper journal', meta: 'Saved in browser' },
                      ].map((row) => (
                        <div
                          key={row.title}
                          className="py-2.5 flex items-center justify-between gap-3"
                          style={{ borderColor: 'var(--border-color)' }}
                        >
                          <span
                            className="flex items-center gap-2 font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <Check
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: 'var(--accent-primary)' }}
                            />
                            <span>{row.title}</span>
                          </span>
                          <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                            {row.meta}
                          </span>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={onContinueGuest}
                      disabled={authBusy}
                      className="meridian-pill-active meridian-pressable min-h-[44px] w-full px-4 rounded-full font-semibold text-sm text-white flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <span>Open guest workspace</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setAuthTab('account')}
                      className="text-xs font-medium text-left hover:underline"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      Switch to cloud sign-in for cross-device sync
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </main>

      {/* Mobile Chart Preview Sheet */}
      {mobilePreviewOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex items-end sm:items-center justify-center p-3"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
          onClick={() => setMobilePreviewOpen(false)}
        >
          <div
            ref={previewSwipe.panelRef}
            className="meridian-sheet-enter w-full max-w-md rounded-xl border p-3.5 flex flex-col gap-3"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              boxShadow: 'var(--shadow-modal)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              {...previewSwipe.swipeHandlers}
              className="flex items-center justify-between touch-none cursor-grab active:cursor-grabbing select-none"
            >
              <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                Market preview
              </span>
              <button
                type="button"
                onClick={() => setMobilePreviewOpen(false)}
                className="p-1.5 rounded-md hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
                aria-label="Close chart preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderInteractiveChart()}
            <button
              type="button"
              onClick={() => {
                setMobilePreviewOpen(false);
                onContinueGuest();
              }}
              className="meridian-pressable min-h-[44px] w-full rounded-lg font-semibold text-xs text-white flex items-center justify-center gap-1.5"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <span>Open full workspace</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Minimal Footer */}
      <footer
        className="w-full border-t shrink-0"
        style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
      >
        <div
          className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>Meridian Chart</span>
          <span>Cloud Sync &amp; Workspace Auth</span>
        </div>
      </footer>
    </div>
  );
};
