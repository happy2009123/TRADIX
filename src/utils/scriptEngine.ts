import { OHLCVBar } from '../types/market';

export interface ScriptPlotOutput {
  title: string;
  color: string;
  lineWidth: number;
  values: (number | null)[];
  kind: 'line' | 'hline';
  hlinePrice?: number;
}

export interface ScriptCompileResult {
  ok: boolean;
  error?: string;
  errorLine?: number;
  plots: ScriptPlotOutput[];
  suggestedPane: 'overlay' | 'oscillator';
  declaredName?: string;
}

export interface SavedCustomScript {
  id: string;
  name: string;
  pane: 'overlay' | 'oscillator';
  code: string;
  updatedAt: number;
}

export const SCRIPT_TEMPLATES: SavedCustomScript[] = [
  {
    id: 'tpl-ema-cross',
    name: 'Dual EMA Ribbon',
    pane: 'overlay',
    updatedAt: 0,
    code: `// MeridianScript: Dual Exponential Moving Average Ribbon
fast = ema(close, 9)
slow = ema(close, 21)
plot(fast, "EMA 9", "#b45309", 2)
plot(slow, "EMA 21", "#f59e0b", 2)`,
  },
  {
    id: 'tpl-donchian',
    name: 'Donchian Breakout',
    pane: 'overlay',
    updatedAt: 0,
    code: `// MeridianScript: 20-bar Donchian Channel
upper = highest(high, 20)
lower = lowest(low, 20)
mid = (upper + lower) / 2
plot(upper, "Upper", "#15803d", 1)
plot(mid, "Basis", "#78716c", 1)
plot(lower, "Lower", "#b91c1c", 1)`,
  },
  {
    id: 'tpl-vol-bands',
    name: 'Volatility Bands',
    pane: 'overlay',
    updatedAt: 0,
    code: `// MeridianScript: Custom SMA + Stdev Bands
basis = sma(close, 20)
dev = stdev(close, 20) * 1.8
plot(basis, "Basis", "#ea580c", 1)
plot(basis + dev, "Upper Band", "#c2410c", 1)
plot(basis - dev, "Lower Band", "#c2410c", 1)`,
  },
  {
    id: 'tpl-rsi-signal',
    name: 'RSI + Signal MA',
    pane: 'oscillator',
    updatedAt: 0,
    code: `// MeridianScript: RSI smoothed with 9-period EMA
r = rsi(close, 14)
sig = ema(r, 9)
plot(r, "RSI 14", "#c2410c", 2)
plot(sig, "Signal", "#f59e0b", 1)
hline(70, "Overbought", "#ef4444")
hline(30, "Oversold", "#22c55e")`,
  },
  {
    id: 'tpl-momentum',
    name: 'Rate of Change %',
    pane: 'oscillator',
    updatedAt: 0,
    code: `// MeridianScript: 12-bar Momentum Oscillator (%)
m = roc(close, 12)
sig = sma(m, 5)
plot(m, "ROC 12", "#a16207", 2)
plot(sig, "Signal 5", "#f97316", 1)
hline(0, "Zero", "#78716c")`,
  },
];

// ---------------------------------------------------------------------------
// Tokenizer (Zero eval / zero Function — pure AST interpreter)
// ---------------------------------------------------------------------------

type TokType =
  | 'num'
  | 'str'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'qmark'
  | 'colon'
  | 'assign'
  | 'eof';

interface Token {
  type: TokType;
  value: string;
  line: number;
}

const DEFAULT_PLOT_COLORS = ['#c2410c', '#f59e0b', '#0b8a4b', '#e11d48', '#c2410c', '#57534e'];
const MAX_SCRIPT_CHARS = 8000;
const MAX_STATEMENTS = 80;
const MAX_PLOTS = 8;

function tokenizeLine(raw: string, lineNum: number): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    if (ch === '/' && raw[i + 1] === '/') {
      break; // line comment
    }
    if (ch === '#') {
      // Allow inline comments only if preceded by whitespace and not a hex color inside string
      break;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let str = '';
      while (j < raw.length && raw[j] !== quote) {
        if (raw[j] === '\\' && j + 1 < raw.length) {
          str += raw[j + 1];
          j += 2;
        } else {
          str += raw[j];
          j++;
        }
      }
      if (j >= raw.length) {
        throw { message: 'Unterminated string literal', line: lineNum };
      }
      tokens.push({ type: 'str', value: str, line: lineNum });
      i = j + 1;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || (ch === '.' && raw[i + 1] >= '0' && raw[i + 1] <= '9')) {
      let j = i;
      while (j < raw.length && ((raw[j] >= '0' && raw[j] <= '9') || raw[j] === '.')) j++;
      const numStr = raw.slice(i, j);
      if (isNaN(Number(numStr))) {
        throw { message: `Invalid number "${numStr}"`, line: lineNum };
      }
      tokens.push({ type: 'num', value: numStr, line: lineNum });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < raw.length && /[A-Za-z0-9_]/.test(raw[j])) j++;
      tokens.push({ type: 'ident', value: raw.slice(i, j), line: lineNum });
      i = j;
      continue;
    }
    const two = raw.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||') {
      tokens.push({ type: 'op', value: two, line: lineNum });
      i += 2;
      continue;
    }
    if (ch === '=') {
      tokens.push({ type: 'assign', value: '=', line: lineNum });
      i++;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '<' || ch === '>' || ch === '!') {
      tokens.push({ type: 'op', value: ch, line: lineNum });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(', line: lineNum });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')', line: lineNum });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ',', line: lineNum });
      i++;
      continue;
    }
    if (ch === '?') {
      tokens.push({ type: 'qmark', value: '?', line: lineNum });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon', value: ':', line: lineNum });
      i++;
      continue;
    }
    throw { message: `Unexpected character "${ch}"`, line: lineNum };
  }
  tokens.push({ type: 'eof', value: '', line: lineNum });
  return tokens;
}

// ---------------------------------------------------------------------------
// Series Math Primitives
// ---------------------------------------------------------------------------

type Series = (number | null)[];
type Value = { kind: 'series'; data: Series } | { kind: 'string'; data: string };

function isFiniteNum(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function seriesToScalar(s: Series, fallback = NaN): number {
  for (let i = s.length - 1; i >= 0; i--) {
    if (isFiniteNum(s[i])) return s[i] as number;
  }
  return fallback;
}

function clampPeriod(raw: number, fallback = 14): number {
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(1, Math.min(500, Math.round(raw)));
}

function calcSMA(src: Series, period: number): Series {
  const n = src.length;
  const p = clampPeriod(period, 14);
  const out: Series = new Array(n).fill(null);
  let sum = 0;
  let validCount = 0;
  const queue: (number | null)[] = [];
  for (let i = 0; i < n; i++) {
    const v = src[i];
    queue.push(v);
    if (isFiniteNum(v)) {
      sum += v;
      validCount++;
    }
    if (queue.length > p) {
      const old = queue.shift();
      if (isFiniteNum(old)) {
        sum -= old;
        validCount--;
      }
    }
    if (queue.length === p && validCount === p) {
      out[i] = sum / p;
    }
  }
  return out;
}

function calcEMA(src: Series, period: number): Series {
  const n = src.length;
  const p = clampPeriod(period, 14);
  const k = 2 / (p + 1);
  const out: Series = new Array(n).fill(null);
  let prev: number | null = null;
  let seedSum = 0;
  let seedCount = 0;
  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!isFiniteNum(v)) {
      out[i] = prev;
      continue;
    }
    if (prev === null) {
      seedSum += v;
      seedCount++;
      if (seedCount === p) {
        prev = seedSum / p;
        out[i] = prev;
      }
    } else {
      prev = v * k + prev * (1 - k);
      out[i] = prev;
    }
  }
  return out;
}

function calcWMA(src: Series, period: number): Series {
  const n = src.length;
  const p = clampPeriod(period, 14);
  const denom = (p * (p + 1)) / 2;
  const out: Series = new Array(n).fill(null);
  for (let i = p - 1; i < n; i++) {
    let sum = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const v = src[i - p + 1 + j];
      if (!isFiniteNum(v)) {
        ok = false;
        break;
      }
      sum += v * (j + 1);
    }
    if (ok) out[i] = sum / denom;
  }
  return out;
}

function calcStdev(src: Series, period: number): Series {
  const n = src.length;
  const p = clampPeriod(period, 20);
  const mean = calcSMA(src, p);
  const out: Series = new Array(n).fill(null);
  for (let i = p - 1; i < n; i++) {
    const m = mean[i];
    if (!isFiniteNum(m)) continue;
    let acc = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const v = src[i - j];
      if (!isFiniteNum(v)) {
        ok = false;
        break;
      }
      acc += (v - m) * (v - m);
    }
    if (ok) out[i] = Math.sqrt(acc / p);
  }
  return out;
}

function calcHighest(src: Series, period: number): Series {
  const n = src.length;
  const p = clampPeriod(period, 20);
  const out: Series = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const start = Math.max(0, i - p + 1);
    if (i - start + 1 < p) continue;
    let best = -Infinity;
    for (let j = start; j <= i; j++) {
      const v = src[j];
      if (isFiniteNum(v) && v > best) best = v;
    }
    if (best !== -Infinity) out[i] = best;
  }
  return out;
}

function calcLowest(src: Series, period: number): Series {
  const n = src.length;
  const p = clampPeriod(period, 20);
  const out: Series = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const start = Math.max(0, i - p + 1);
    if (i - start + 1 < p) continue;
    let best = Infinity;
    for (let j = start; j <= i; j++) {
      const v = src[j];
      if (isFiniteNum(v) && v < best) best = v;
    }
    if (best !== Infinity) out[i] = best;
  }
  return out;
}

function calcRSI(src: Series, period: number): Series {
  const n = src.length;
  const p = clampPeriod(period, 14);
  const out: Series = new Array(n).fill(null);
  if (n <= p) return out;
  let gainSum = 0;
  let lossSum = 0;
  let valid = 0;
  let startIdx = -1;
  for (let i = 1; i < n; i++) {
    const cur = src[i];
    const prev = src[i - 1];
    if (!isFiniteNum(cur) || !isFiniteNum(prev)) continue;
    const diff = cur - prev;
    gainSum += diff > 0 ? diff : 0;
    lossSum += diff < 0 ? -diff : 0;
    valid++;
    if (valid === p) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === -1) return out;
  let avgGain = gainSum / p;
  let avgLoss = lossSum / p;
  out[startIdx] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = startIdx + 1; i < n; i++) {
    const cur = src[i];
    const prev = src[i - 1];
    if (!isFiniteNum(cur) || !isFiniteNum(prev)) {
      out[i] = out[i - 1];
      continue;
    }
    const diff = cur - prev;
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (p - 1) + g) / p;
    avgLoss = (avgLoss * (p - 1) + l) / p;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function calcATR(bars: OHLCVBar[], period: number): Series {
  const n = bars.length;
  const p = clampPeriod(period, 14);
  const tr: Series = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      tr[i] = bars[i].high - bars[i].low;
    } else {
      const pc = bars[i - 1].close;
      tr[i] = Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - pc),
        Math.abs(bars[i].low - pc)
      );
    }
  }
  return calcSMA(tr, p);
}

// ---------------------------------------------------------------------------
// Recursive-Descent Expression Parser & Evaluator
// ---------------------------------------------------------------------------

class LineParser {
  private pos = 0;
  constructor(
    private tokens: Token[],
    private lineNum: number,
    private len: number,
    private env: Map<string, Series>,
    private bars: OHLCVBar[],
    private plots: ScriptPlotOutput[],
    private onDeclaredName: (name: string) => void
  ) {}

  private peek(): Token {
    return this.tokens[this.pos] ?? { type: 'eof', value: '', line: this.lineNum };
  }

  private next(): Token {
    return this.tokens[this.pos++] ?? { type: 'eof', value: '', line: this.lineNum };
  }

  private constSeries(v: number): Series {
    return new Array(this.len).fill(v);
  }

  private expectSeries(val: Value, ctx: string): Series {
    if (val.kind !== 'series') {
      throw { message: `Expected numeric series in ${ctx}`, line: this.lineNum };
    }
    return val.data;
  }

  parseStatement(): void {
    const first = this.peek();
    if (first.type === 'eof') return;

    // Assignment: ident = expr
    if (first.type === 'ident' && this.tokens[this.pos + 1]?.type === 'assign') {
      const name = this.next().value;
      if (['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'tr'].includes(name)) {
        throw { message: `Cannot overwrite built-in series "${name}"`, line: this.lineNum };
      }
      this.next(); // consume '='
      const val = this.parseTernary();
      if (this.peek().type !== 'eof') {
        throw { message: `Unexpected token "${this.peek().value}"`, line: this.lineNum };
      }
      this.env.set(name, this.expectSeries(val, `assignment to ${name}`));
      return;
    }

    // Standalone expression (plot, hline, study)
    this.parseTernary();
    if (this.peek().type !== 'eof') {
      throw { message: `Unexpected token "${this.peek().value}"`, line: this.lineNum };
    }
  }

  private parseTernary(): Value {
    const condVal = this.parseOr();
    if (this.peek().type === 'qmark') {
      this.next();
      const tVal = this.parseTernary();
      if (this.peek().type !== 'colon') {
        throw { message: 'Expected ":" in ternary expression', line: this.lineNum };
      }
      this.next();
      const fVal = this.parseTernary();
      const cond = this.expectSeries(condVal, 'ternary condition');
      const tv = this.expectSeries(tVal, 'ternary true branch');
      const fv = this.expectSeries(fVal, 'ternary false branch');
      const out: Series = new Array(this.len).fill(null);
      for (let i = 0; i < this.len; i++) {
        out[i] = isFiniteNum(cond[i]) && cond[i] !== 0 ? tv[i] : fv[i];
      }
      return { kind: 'series', data: out };
    }
    return condVal;
  }

  private parseOr(): Value {
    let left = this.parseAnd();
    while (
      (this.peek().type === 'op' && this.peek().value === '||') ||
      (this.peek().type === 'ident' && this.peek().value === 'or')
    ) {
      this.next();
      const right = this.parseAnd();
      const a = this.expectSeries(left, 'or');
      const b = this.expectSeries(right, 'or');
      const out: Series = new Array(this.len).fill(null);
      for (let i = 0; i < this.len; i++) {
        out[i] = (isFiniteNum(a[i]) && a[i] !== 0) || (isFiniteNum(b[i]) && b[i] !== 0) ? 1 : 0;
      }
      left = { kind: 'series', data: out };
    }
    return left;
  }

  private parseAnd(): Value {
    let left = this.parseCompare();
    while (
      (this.peek().type === 'op' && this.peek().value === '&&') ||
      (this.peek().type === 'ident' && this.peek().value === 'and')
    ) {
      this.next();
      const right = this.parseCompare();
      const a = this.expectSeries(left, 'and');
      const b = this.expectSeries(right, 'and');
      const out: Series = new Array(this.len).fill(null);
      for (let i = 0; i < this.len; i++) {
        out[i] = isFiniteNum(a[i]) && a[i] !== 0 && isFiniteNum(b[i]) && b[i] !== 0 ? 1 : 0;
      }
      left = { kind: 'series', data: out };
    }
    return left;
  }

  private parseCompare(): Value {
    let left = this.parseAdd();
    while (
      this.peek().type === 'op' &&
      ['>', '<', '>=', '<=', '==', '!='].includes(this.peek().value)
    ) {
      const op = this.next().value;
      const right = this.parseAdd();
      const a = this.expectSeries(left, op);
      const b = this.expectSeries(right, op);
      const out: Series = new Array(this.len).fill(null);
      for (let i = 0; i < this.len; i++) {
        if (!isFiniteNum(a[i]) || !isFiniteNum(b[i])) {
          out[i] = null;
        } else {
          const av = a[i] as number;
          const bv = b[i] as number;
          out[i] =
            op === '>' ? (av > bv ? 1 : 0)
            : op === '<' ? (av < bv ? 1 : 0)
            : op === '>=' ? (av >= bv ? 1 : 0)
            : op === '<=' ? (av <= bv ? 1 : 0)
            : op === '==' ? (av === bv ? 1 : 0)
            : av !== bv ? 1 : 0;
        }
      }
      left = { kind: 'series', data: out };
    }
    return left;
  }

  private parseAdd(): Value {
    let left = this.parseMul();
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      const right = this.parseMul();
      const a = this.expectSeries(left, op);
      const b = this.expectSeries(right, op);
      const out: Series = new Array(this.len).fill(null);
      for (let i = 0; i < this.len; i++) {
        out[i] =
          isFiniteNum(a[i]) && isFiniteNum(b[i])
            ? op === '+'
              ? (a[i] as number) + (b[i] as number)
              : (a[i] as number) - (b[i] as number)
            : null;
      }
      left = { kind: 'series', data: out };
    }
    return left;
  }

  private parseMul(): Value {
    let left = this.parseUnary();
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%')
    ) {
      const op = this.next().value;
      const right = this.parseUnary();
      const a = this.expectSeries(left, op);
      const b = this.expectSeries(right, op);
      const out: Series = new Array(this.len).fill(null);
      for (let i = 0; i < this.len; i++) {
        if (!isFiniteNum(a[i]) || !isFiniteNum(b[i])) {
          out[i] = null;
        } else {
          const av = a[i] as number;
          const bv = b[i] as number;
          if (op === '*') out[i] = av * bv;
          else if (op === '/') out[i] = bv === 0 ? null : av / bv;
          else out[i] = bv === 0 ? null : av % bv;
        }
      }
      left = { kind: 'series', data: out };
    }
    return left;
  }

  private parseUnary(): Value {
    if (this.peek().type === 'op' && this.peek().value === '-') {
      this.next();
      const v = this.expectSeries(this.parseUnary(), 'unary -');
      return { kind: 'series', data: v.map((x) => (isFiniteNum(x) ? -x : null)) };
    }
    if (this.peek().type === 'op' && this.peek().value === '+') {
      this.next();
      return this.parseUnary();
    }
    if (
      (this.peek().type === 'op' && this.peek().value === '!') ||
      (this.peek().type === 'ident' && this.peek().value === 'not')
    ) {
      this.next();
      const v = this.expectSeries(this.parseUnary(), 'not');
      return { kind: 'series', data: v.map((x) => (isFiniteNum(x) && x !== 0 ? 0 : 1)) };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Value {
    const tok = this.peek();
    if (tok.type === 'num') {
      this.next();
      return { kind: 'series', data: this.constSeries(Number(tok.value)) };
    }
    if (tok.type === 'str') {
      this.next();
      return { kind: 'string', data: tok.value };
    }
    if (tok.type === 'lparen') {
      this.next();
      const val = this.parseTernary();
      if (this.peek().type !== 'rparen') {
        throw { message: 'Expected ")"', line: this.lineNum };
      }
      this.next();
      return val;
    }
    if (tok.type === 'ident') {
      this.next();
      if (this.peek().type === 'lparen') {
        return this.parseCall(tok.value);
      }
      if (tok.value === 'true') return { kind: 'series', data: this.constSeries(1) };
      if (tok.value === 'false') return { kind: 'series', data: this.constSeries(0) };
      const existing = this.env.get(tok.value);
      if (!existing) {
        throw { message: `Unknown identifier "${tok.value}"`, line: this.lineNum };
      }
      return { kind: 'series', data: existing };
    }
    throw { message: `Unexpected token "${tok.value || 'end of line'}"`, line: this.lineNum };
  }

  private parseCall(fnName: string): Value {
    this.next(); // consume '('
    const args: Value[] = [];
    if (this.peek().type !== 'rparen') {
      while (true) {
        args.push(this.parseTernary());
        if (this.peek().type === 'comma') {
          this.next();
        } else {
          break;
        }
      }
    }
    if (this.peek().type !== 'rparen') {
      throw { message: `Expected ")" after arguments to ${fnName}()`, line: this.lineNum };
    }
    this.next(); // consume ')'

    const fn = fnName.toLowerCase();
    const sArg = (idx: number): Series => {
      if (!args[idx]) throw { message: `${fnName}() missing argument ${idx + 1}`, line: this.lineNum };
      return this.expectSeries(args[idx], `${fnName}()`);
    };
    const nArg = (idx: number, fallback: number): number => {
      const a = args[idx];
      if (!a) return fallback;
      if (a.kind !== 'series') throw { message: `${fnName}() expected number`, line: this.lineNum };
      return seriesToScalar(a.data, fallback);
    };
    const strArg = (idx: number, fallback: string): string => {
      const a = args[idx];
      if (!a) return fallback;
      if (a.kind === 'string') return a.data;
      return fallback;
    };

    switch (fn) {
      case 'sma':
        return { kind: 'series', data: calcSMA(sArg(0), nArg(1, 14)) };
      case 'ema':
        return { kind: 'series', data: calcEMA(sArg(0), nArg(1, 14)) };
      case 'wma':
        return { kind: 'series', data: calcWMA(sArg(0), nArg(1, 14)) };
      case 'rsi':
        return { kind: 'series', data: calcRSI(sArg(0), nArg(1, 14)) };
      case 'stdev':
        return { kind: 'series', data: calcStdev(sArg(0), nArg(1, 20)) };
      case 'highest':
        return { kind: 'series', data: calcHighest(sArg(0), nArg(1, 20)) };
      case 'lowest':
        return { kind: 'series', data: calcLowest(sArg(0), nArg(1, 20)) };
      case 'atr':
        return { kind: 'series', data: calcATR(this.bars, nArg(0, 14)) };
      case 'change': {
        const src = sArg(0);
        const len = clampPeriod(nArg(1, 1), 1);
        const out: Series = new Array(this.len).fill(null);
        for (let i = len; i < this.len; i++) {
          const cur = src[i];
          const prev = src[i - len];
          out[i] = isFiniteNum(cur) && isFiniteNum(prev) ? cur - prev : null;
        }
        return { kind: 'series', data: out };
      }
      case 'roc': {
        const src = sArg(0);
        const len = clampPeriod(nArg(1, 12), 12);
        const out: Series = new Array(this.len).fill(null);
        for (let i = len; i < this.len; i++) {
          const cur = src[i];
          const prev = src[i - len];
          out[i] = isFiniteNum(cur) && isFiniteNum(prev) && prev !== 0 ? ((cur - prev) / prev) * 100 : null;
        }
        return { kind: 'series', data: out };
      }
      case 'abs': {
        const src = sArg(0);
        return { kind: 'series', data: src.map((x) => (isFiniteNum(x) ? Math.abs(x) : null)) };
      }
      case 'sqrt': {
        const src = sArg(0);
        return { kind: 'series', data: src.map((x) => (isFiniteNum(x) && x >= 0 ? Math.sqrt(x) : null)) };
      }
      case 'max': {
        const a = sArg(0);
        const b = sArg(1);
        return {
          kind: 'series',
          data: a.map((x, i) => (isFiniteNum(x) && isFiniteNum(b[i]) ? Math.max(x, b[i] as number) : null)),
        };
      }
      case 'min': {
        const a = sArg(0);
        const b = sArg(1);
        return {
          kind: 'series',
          data: a.map((x, i) => (isFiniteNum(x) && isFiniteNum(b[i]) ? Math.min(x, b[i] as number) : null)),
        };
      }
      case 'nz': {
        const src = sArg(0);
        const rep = nArg(1, 0);
        return { kind: 'series', data: src.map((x) => (isFiniteNum(x) ? x : rep)) };
      }
      case 'crossover': {
        const a = sArg(0);
        const b = sArg(1);
        const out: Series = new Array(this.len).fill(0);
        for (let i = 1; i < this.len; i++) {
          if (
            isFiniteNum(a[i - 1]) &&
            isFiniteNum(b[i - 1]) &&
            isFiniteNum(a[i]) &&
            isFiniteNum(b[i])
          ) {
            out[i] = (a[i - 1] as number) <= (b[i - 1] as number) && (a[i] as number) > (b[i] as number) ? 1 : 0;
          }
        }
        return { kind: 'series', data: out };
      }
      case 'crossunder': {
        const a = sArg(0);
        const b = sArg(1);
        const out: Series = new Array(this.len).fill(0);
        for (let i = 1; i < this.len; i++) {
          if (
            isFiniteNum(a[i - 1]) &&
            isFiniteNum(b[i - 1]) &&
            isFiniteNum(a[i]) &&
            isFiniteNum(b[i])
          ) {
            out[i] = (a[i - 1] as number) >= (b[i - 1] as number) && (a[i] as number) < (b[i] as number) ? 1 : 0;
          }
        }
        return { kind: 'series', data: out };
      }
      case 'study':
      case 'indicator': {
        const nm = strArg(0, '').trim();
        if (nm) this.onDeclaredName(nm);
        return { kind: 'series', data: this.constSeries(0) };
      }
      case 'plot': {
        if (this.plots.length >= MAX_PLOTS) {
          throw { message: `Maximum of ${MAX_PLOTS} plot()/hline() calls exceeded`, line: this.lineNum };
        }
        const series = sArg(0);
        const title = strArg(1, `Plot ${this.plots.length + 1}`);
        const color = strArg(2, DEFAULT_PLOT_COLORS[this.plots.length % DEFAULT_PLOT_COLORS.length]);
        const width = Math.max(1, Math.min(4, Math.round(nArg(3, 2))));
        this.plots.push({ title, color, lineWidth: width, values: series, kind: 'line' });
        return { kind: 'series', data: series };
      }
      case 'hline': {
        if (this.plots.length >= MAX_PLOTS) {
          throw { message: `Maximum of ${MAX_PLOTS} plot()/hline() calls exceeded`, line: this.lineNum };
        }
        const price = nArg(0, 0);
        const title = strArg(1, `Level ${price}`);
        const color = strArg(2, '#78716c');
        this.plots.push({
          title,
          color,
          lineWidth: 1,
          values: this.constSeries(price),
          kind: 'hline',
          hlinePrice: price,
        });
        return { kind: 'series', data: this.constSeries(price) };
      }
      default:
        throw { message: `Unknown function "${fnName}()"`, line: this.lineNum };
    }
  }
}

/**
 * Safely compiles and evaluates a MeridianScript custom indicator against OHLCV bars.
 * Never uses eval() or new Function().
 */
export function runMeridianScript(code: string, bars: OHLCVBar[]): ScriptCompileResult {
  const source = (code || '').trim();
  if (!source) {
    return { ok: false, error: 'Script is empty', errorLine: 1, plots: [], suggestedPane: 'overlay' };
  }
  if (source.length > MAX_SCRIPT_CHARS) {
    return {
      ok: false,
      error: `Script exceeds ${MAX_SCRIPT_CHARS} character limit`,
      errorLine: 1,
      plots: [],
      suggestedPane: 'overlay',
    };
  }

  const len = bars.length;
  const open = bars.map((b) => b.open);
  const high = bars.map((b) => b.high);
  const low = bars.map((b) => b.low);
  const close = bars.map((b) => b.close);
  const volume = bars.map((b) => b.volume);
  const hl2 = bars.map((b) => (b.high + b.low) / 2);
  const hlc3 = bars.map((b) => (b.high + b.low + b.close) / 3);
  const ohlc4 = bars.map((b) => (b.open + b.high + b.low + b.close) / 4);
  const tr: Series = bars.map((b, i) =>
    i === 0
      ? b.high - b.low
      : Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close))
  );

  const env = new Map<string, Series>([
    ['open', open],
    ['high', high],
    ['low', low],
    ['close', close],
    ['volume', volume],
    ['hl2', hl2],
    ['hlc3', hlc3],
    ['ohlc4', ohlc4],
    ['tr', tr],
  ]);

  const plots: ScriptPlotOutput[] = [];
  let declaredName: string | undefined;

  const lines = source.split(/\r?\n/);
  if (lines.length > MAX_STATEMENTS) {
    return {
      ok: false,
      error: `Script exceeds ${MAX_STATEMENTS} line limit`,
      errorLine: MAX_STATEMENTS,
      plots: [],
      suggestedPane: 'overlay',
    };
  }

  try {
    for (let i = 0; i < lines.length; i++) {
      const lineNum = i + 1;
      const trimmed = lines[i].trim();
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;
      const tokens = tokenizeLine(trimmed, lineNum);
      const parser = new LineParser(tokens, lineNum, len, env, bars, plots, (nm) => {
        declaredName = nm;
      });
      parser.parseStatement();
    }
  } catch (err) {
    const e = err as { message?: string; line?: number };
    return {
      ok: false,
      error: e.message || 'Syntax error',
      errorLine: e.line ?? 1,
      plots: [],
      suggestedPane: 'overlay',
    };
  }

  if (plots.length === 0) {
    return {
      ok: false,
      error: 'Add at least one plot(series, "Label", "#color") call to draw output on the chart.',
      errorLine: lines.length,
      plots: [],
      suggestedPane: 'overlay',
    };
  }

  // Heuristic: suggest oscillator pane if latest plot values are far from price scale
  let suggestedPane: 'overlay' | 'oscillator' = 'overlay';
  const lastClose = bars[bars.length - 1]?.close ?? 0;
  const linePlots = plots.filter((p) => p.kind === 'line');
  if (lastClose > 10 && linePlots.length > 0) {
    const latest = seriesToScalar(linePlots[0].values, NaN);
    if (Number.isFinite(latest) && Math.abs(latest) < lastClose * 0.15) {
      suggestedPane = 'oscillator';
    }
  }

  return { ok: true, plots, suggestedPane, declaredName };
}

const CUSTOM_SCRIPTS_STORAGE_KEY = 'meridian_custom_scripts_v1';

export function loadSavedCustomScripts(): SavedCustomScript[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_SCRIPTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is SavedCustomScript =>
        s &&
        typeof s.id === 'string' &&
        typeof s.name === 'string' &&
        typeof s.code === 'string' &&
        (s.pane === 'overlay' || s.pane === 'oscillator')
    );
  } catch {
    return [];
  }
}

export function saveCustomScripts(list: SavedCustomScript[]): void {
  try {
    window.localStorage.setItem(CUSTOM_SCRIPTS_STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}
