import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  Code2,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { IndicatorConfig, OHLCVBar } from '../types/market';
import {
  loadSavedCustomScripts,
  runMeridianScript,
  SavedCustomScript,
  saveCustomScripts,
  SCRIPT_TEMPLATES,
} from '../utils/scriptEngine';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface ScriptEditorModalProps {
  open: boolean;
  onClose: () => void;
  bars: OHLCVBar[];
  symbol: string;
  onAddIndicator: (ind: IndicatorConfig) => void;
}

const REFERENCE_FUNCS = [
  'sma(src, len)',
  'ema(src, len)',
  'wma(src, len)',
  'rsi(src, len)',
  'atr(len)',
  'stdev(src, len)',
  'highest(src, len)',
  'lowest(src, len)',
  'change(src, len)',
  'roc(src, len)',
  'crossover(a, b)',
  'crossunder(a, b)',
  'plot(src, "Name", "#hex", w)',
  'hline(price, "Name", "#hex")',
];

export const ScriptEditorModal: React.FC<ScriptEditorModalProps> = ({
  open,
  onClose,
  bars,
  symbol,
  onAddIndicator,
}) => {
  const [savedScripts, setSavedScripts] = useState<SavedCustomScript[]>([]);
  const [activeId, setActiveId] = useState<string>(SCRIPT_TEMPLATES[0].id);
  const [name, setName] = useState<string>(SCRIPT_TEMPLATES[0].name);
  const [pane, setPane] = useState<'overlay' | 'oscillator'>(SCRIPT_TEMPLATES[0].pane);
  const [code, setCode] = useState<string>(SCRIPT_TEMPLATES[0].code);
  const [justSaved, setJustSaved] = useState(false);
  const swipe = useSwipeDownToClose({ onClose });

  useEffect(() => {
    if (!open) return;
    setSavedScripts(loadSavedCustomScripts());
  }, [open]);

  const compileResult = useMemo(() => runMeridianScript(code, bars), [code, bars]);

  if (!open) return null;

  const handleLoadScript = (s: SavedCustomScript) => {
    setActiveId(s.id);
    setName(s.name);
    setPane(s.pane);
    setCode(s.code);
    setJustSaved(false);
  };

  const handleSaveScript = () => {
    const cleanName = name.trim() || 'Custom Script';
    const isExistingSaved = savedScripts.some((s) => s.id === activeId);
    const id = isExistingSaved ? activeId : `script-${Date.now()}`;
    const entry: SavedCustomScript = {
      id,
      name: cleanName,
      pane,
      code,
      updatedAt: Date.now(),
    };
    const next = isExistingSaved
      ? savedScripts.map((s) => (s.id === activeId ? entry : s))
      : [entry, ...savedScripts];
    setSavedScripts(next);
    setActiveId(id);
    saveCustomScripts(next);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1600);
  };

  const handleDeleteSaved = (id: string) => {
    const next = savedScripts.filter((s) => s.id !== id);
    setSavedScripts(next);
    saveCustomScripts(next);
    if (activeId === id) {
      handleLoadScript(SCRIPT_TEMPLATES[0]);
    }
  };

  const handleApplyToChart = () => {
    if (!compileResult.ok) return;
    const cleanName = compileResult.declaredName || name.trim() || 'Custom Script';
    const primaryColor = compileResult.plots[0]?.color || '#b45309';
    const secondaryColor = compileResult.plots[1]?.color;
    const tertiaryColor = compileResult.plots[2]?.color;
    const indicator: IndicatorConfig = {
      uid: `script-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      id: 'script',
      name: cleanName,
      category: pane,
      visible: true,
      color: primaryColor,
      secondaryColor,
      tertiaryColor,
      lineWidth: compileResult.plots[0]?.lineWidth || 2,
      params: {},
      scriptCode: code,
      scriptName: cleanName,
      scriptPane: pane,
    };
    onAddIndicator(indicator);
    onClose();
  };

  const handleNewBlank = () => {
    setActiveId(`new-${Date.now()}`);
    setName('My Indicator');
    setPane('overlay');
    setCode(`// Custom MeridianScript for ${symbol}\nline1 = sma(close, 14)\nplot(line1, "SMA 14", "#b45309", 2)`);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 md:p-5"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="MeridianScript Studio"
    >
      <div
        ref={swipe.panelRef}
        className="meridian-modal-enter w-full max-w-4xl max-h-[88dvh] rounded-2xl border flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          {...swipe.swipeHandlers}
          className="flex items-center justify-between gap-3 px-5 py-3.5 border-b shrink-0 touch-none cursor-grab active:cursor-grabbing select-none"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Code2 className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[14px] font-semibold leading-tight truncate">MeridianScript Studio</h2>
                <span
                  className="hidden sm:inline text-[10px] font-mono-tabular px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {symbol} · {bars.length} bars
                </span>
              </div>
              <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                Write custom overlays &amp; oscillators with real-time compilation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="meridian-btn-icon w-8 h-8 shrink-0"
            aria-label="Close script editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Library Column */}
          <div
            className="md:w-56 shrink-0 border-b md:border-b-0 md:border-r p-3 overflow-y-auto flex md:flex-col gap-2"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-sidebar)',
            }}
          >
            <button
              type="button"
              onClick={handleNewBlank}
              className="meridian-btn-soft shrink-0 flex items-center justify-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Script</span>
            </button>

            <div className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible">
              <div
                className="hidden md:block text-[11px] font-medium px-2 pt-1.5"
                style={{ color: 'var(--text-muted)' }}
              >
                Templates
              </div>
              {SCRIPT_TEMPLATES.map((tpl) => {
                const active = activeId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleLoadScript(tpl)}
                    className="meridian-pressable shrink-0 text-left px-2.5 py-2 rounded-xl text-xs transition-colors whitespace-nowrap md:whitespace-normal hover:bg-[var(--bg-surface-hover)]"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                    }}
                  >
                    <div className="font-semibold leading-tight">{tpl.name}</div>
                    <div
                      className="hidden md:block text-[10px] capitalize mt-0.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {tpl.pane}
                    </div>
                  </button>
                );
              })}

              {savedScripts.length > 0 && (
                <>
                  <div
                    className="hidden md:block text-[11px] font-medium px-2 pt-2.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Saved
                  </div>
                  {savedScripts.map((s) => {
                    const active = activeId === s.id;
                    return (
                      <div
                        key={s.id}
                        className="shrink-0 flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-xl text-xs transition-colors hover:bg-[var(--bg-surface-hover)]"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadScript(s)}
                          className="text-left flex-1 min-w-0 truncate font-medium"
                          style={{
                            color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                          }}
                        >
                          {s.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSaved(s.id)}
                          className="p-1 rounded-full opacity-60 hover:opacity-100"
                          style={{ color: 'var(--bearish)' }}
                          title="Delete saved script"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>

          {/* Right Editor Column */}
          <div className="flex-1 min-w-0 flex flex-col p-4 gap-3 overflow-y-auto">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Indicator name"
                className="flex-1 min-w-[160px] h-9 px-3 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              />
              <div
                className="flex items-center rounded-xl border p-1 text-[11px] gap-1"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
              >
                <button
                  type="button"
                  onClick={() => setPane('overlay')}
                  className="meridian-pressable px-3 h-7 rounded-lg font-semibold transition-colors"
                  style={{
                    backgroundColor: pane === 'overlay' ? 'var(--accent-soft)' : 'transparent',
                    color: pane === 'overlay' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  Price Overlay
                </button>
                <button
                  type="button"
                  onClick={() => setPane('oscillator')}
                  className="meridian-pressable px-3 h-7 rounded-lg font-semibold transition-colors"
                  style={{
                    backgroundColor: pane === 'oscillator' ? 'var(--accent-soft)' : 'transparent',
                    color:
                      pane === 'oscillator' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  Lower Pane
                </button>
              </div>
            </div>

            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              rows={11}
              className="w-full flex-1 min-h-[200px] p-3.5 rounded-xl border font-mono-tabular text-xs leading-relaxed resize-none focus:outline-none focus:border-[var(--accent-primary)]"
              style={{
                backgroundColor: 'var(--bg-chart)',
                borderColor: compileResult.ok ? 'var(--border-color)' : 'var(--bearish)',
                color: 'var(--text-primary)',
              }}
              aria-label="MeridianScript source code"
            />

            {/* Compile status / preview outputs */}
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: compileResult.ok ? 'var(--border-color)' : 'var(--bearish)',
              }}
            >
              {compileResult.ok ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-flex items-center gap-1 font-semibold"
                      style={{ color: 'var(--bullish)' }}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Ready ({compileResult.plots.length} plot{compileResult.plots.length === 1 ? '' : 's'})
                    </span>
                    {compileResult.plots.map((p, idx) => {
                      const lastVal = [...p.values].reverse().find((v) => typeof v === 'number' && Number.isFinite(v));
                      return (
                        <span
                          key={`${p.title}-${idx}`}
                          className="inline-flex items-center gap-1 font-mono-tabular text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: p.color }}
                          />
                          <span>{p.title}</span>
                          {typeof lastVal === 'number' && (
                            <span style={{ color: 'var(--text-primary)' }}>
                              {lastVal.toFixed(2)}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                  {compileResult.suggestedPane !== pane && (
                    <button
                      type="button"
                      onClick={() => setPane(compileResult.suggestedPane)}
                      className="text-[11px] underline"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      Switch to {compileResult.suggestedPane === 'oscillator' ? 'Lower Pane' : 'Overlay'}
                    </button>
                  )}
                </div>
              ) : (
                <div
                  className="flex items-start gap-2"
                  style={{ color: 'var(--bearish)' }}
                >
                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>
                    Line {compileResult.errorLine ?? 1}: {compileResult.error}
                  </span>
                </div>
              )}
            </div>

            {/* Compact Function Reference */}
            <div className="flex flex-wrap gap-1.5">
              {REFERENCE_FUNCS.map((sig) => (
                <code
                  key={sig}
                  className="text-[10px] font-mono-tabular px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {sig}
                </code>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          className="flex items-center justify-between gap-2 px-5 py-3 border-t shrink-0"
          style={{
            borderColor: 'var(--border-color)',
            backgroundColor: 'var(--bg-sidebar)',
          }}
        >
          <span className="hidden sm:inline text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Sandboxed interpreter · saved locally · built-in series: open, high, low, close, volume, hl2, hlc3, ohlc4, tr
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleSaveScript}
              className="meridian-btn-secondary flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold"
            >
              {justSaved ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--bullish)' }} /> : <Bookmark className="w-3.5 h-3.5" />}
              <span>{justSaved ? 'Saved' : 'Save Script'}</span>
            </button>
            <button
              type="button"
              onClick={handleApplyToChart}
              disabled={!compileResult.ok}
              className="meridian-btn-primary flex items-center gap-1.5 h-8 px-4 rounded-full text-xs font-semibold disabled:opacity-40"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Add to Chart</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
