import {
  cleanPineConfig,
  DEFAULT_TUNE,
  type Candle,
  type Features,
  type PineConfig,
  type Regime,
  type Settings,
  type Side,
  type Signal,
  type StrategyId,
  type Tune
} from './types.js';
import { atr, cci, closes, dmi, ema, kdj, rsi, sma, stochRsi, vwap } from './ta.js';
import { type HtfCtx, htfIndexAt, regimeAt } from './regime.js';
import { planPineRisk } from './risk.js';
import { buildCandleScenario, buildChartScenario, buildScenario } from './scenario.js';
import { CHART_NAME } from './chartpatterns.js';
import { detectCandles, PATTERN_INFO } from './patterns.js';
import { TF_MS } from './time.js';

export interface LtfCtx {
  candles: Candle[];
  pine: PineConfig;
  ema9: number[];
  vwap: number[];
  rsi: number[];
  stochRsiK: number[];
  stochRsiD: number[];
  atr: number[];
  atrMa: number[];
  cci: number[];
  kdjK: number[];
  kdjD: number[];
  kdjJ: number[];
  diPlus: number[];
  diMinus: number[];
  adx: number[];
  volMa: number[];
}

export function buildLtf(candles: Candle[], pineRaw?: Partial<PineConfig> | null): LtfCtx {
  const pine = cleanPineConfig(pineRaw);
  const c = closes(candles);
  const atrVals = atr(candles, pine.atrLength);
  const stRsi = stochRsi(candles, pine.stochSmoothK, pine.stochSmoothD, pine.rsiLength, pine.stochRsiLength);
  const kdjVals = kdj(candles, pine.kdjLength, pine.kdjSmoothK, pine.kdjSmoothD);
  const dmiVals = dmi(candles, pine.adxLength, pine.adxSmoothing);
  return {
    candles,
    pine,
    ema9: ema(c, pine.emaLength),
    vwap: vwap(candles, 'ohlc4').vwap,
    rsi: rsi(c, pine.rsiLength),
    stochRsiK: stRsi.k,
    stochRsiD: stRsi.d,
    atr: atrVals,
    atrMa: sma(atrVals, pine.atrMaLength),
    cci: cci(candles, pine.cciLength).cci,
    kdjK: kdjVals.k,
    kdjD: kdjVals.d,
    kdjJ: kdjVals.j,
    diPlus: dmiVals.plus,
    diMinus: dmiVals.minus,
    adx: dmiVals.adx,
    volMa: sma(candles.map((x) => x.v), 20)
  };
}

export const WARMUP = 120;

export interface UsedCross {
  long?: number; // timestamp (crossTime or signal.time) of last LONG trade
  short?: number; // timestamp (crossTime or signal.time) of last SHORT trade
}

interface Raw {
  strategy: StrategyId;
  side: Side;
  entry: number;
  sl: number;
  tp: number;
  zone?: { top: number; bottom: number };
  swept?: number;
  rangeHigh?: number;
  rangeLow?: number;
  trendAligned: number;
  // pattern playbooks
  pattern?: string;
  patternTf?: string;
  drawing?: Signal['drawing'];
  chart?: { level: number; height: number };
  candle?: { move: number };
  qty?: number;
  plannedRiskUsd?: number;
  rewardUsd?: number;
  crossTime?: number;
  leverage?: number;
  margin?: number;
  notional?: number;
  slPct?: number;
  estLossUsd?: number;
  confluence?: {
    ema9: number;
    vwap: number;
    rsi: number;
    stochK: number;
    stochD: number;
    cci: number;
    kdjK: number;
    kdjD: number;
    kdjJ: number;
    adx: number;
    diPlus: number;
    diMinus: number;
    atr: number;
    barsSinceCross: number;
    htfAligned?: boolean;
  };
}

// ---------------- candlestick reversal (from the pattern notes) ----------------
const BULL_CANDLES: Record<string, number> = { hammer: 1, inverted_hammer: 1, dragonfly_doji: 1, bullish_engulfing: 2, piercing_line: 2, tweezer_bottom: 2, morning_star: 3, three_white_soldiers: 3 };
const BEAR_CANDLES: Record<string, number> = { shooting_star: 1, hanging_man: 1, gravestone_doji: 1, bearish_engulfing: 2, dark_cloud_cover: 2, tweezer_top: 2, evening_star: 3, three_black_crows: 3 };

function isCrossUp(L: LtfCtx, k: number): boolean {
  return (
    k >= 1 &&
    Number.isFinite(L.ema9[k - 1]) &&
    Number.isFinite(L.vwap[k - 1]) &&
    Number.isFinite(L.ema9[k]) &&
    Number.isFinite(L.vwap[k]) &&
    L.ema9[k - 1] <= L.vwap[k - 1] &&
    L.ema9[k] > L.vwap[k]
  );
}

function isCrossDown(L: LtfCtx, k: number): boolean {
  return (
    k >= 1 &&
    Number.isFinite(L.ema9[k - 1]) &&
    Number.isFinite(L.vwap[k - 1]) &&
    Number.isFinite(L.ema9[k]) &&
    Number.isFinite(L.vwap[k]) &&
    L.ema9[k - 1] >= L.vwap[k - 1] &&
    L.ema9[k] < L.vwap[k]
  );
}

function bullConfluenceAt(L: LtfCtx, k: number, p: PineConfig): boolean {
  if (k < p.emaSlopeBars) return false;
  const eNow = L.ema9[k];
  const ePrev = L.ema9[k - p.emaSlopeBars];
  const r = L.rsi[k];
  const sk = L.stochRsiK[k];
  const sd = L.stochRsiD[k];
  const cc = L.cci[k];
  const kk = L.kdjK[k];
  const kd = L.kdjD[k];
  const kj = L.kdjJ[k];
  const ax = L.adx[k];
  const dip = L.diPlus[k];
  const dim = L.diMinus[k];
  const a = L.atr[k];
  const aMa = L.atrMa[k];
  if (![eNow, ePrev, r, sk, sd, cc, kk, kd, kj, ax, dip, dim, a].every(Number.isFinite)) return false;
  if (p.useAtrFilter && (!Number.isFinite(aMa) || !(a > aMa))) return false;
  return (
    r > p.rsiBuyLevel &&
    sk > sd &&
    sk > 50 &&
    cc > p.cciLevel &&
    kk > kd &&
    kj > kd &&
    ax > p.adxThreshold &&
    dip > dim &&
    eNow > ePrev
  );
}

function bearConfluenceAt(L: LtfCtx, k: number, p: PineConfig): boolean {
  if (k < p.emaSlopeBars) return false;
  const eNow = L.ema9[k];
  const ePrev = L.ema9[k - p.emaSlopeBars];
  const r = L.rsi[k];
  const sk = L.stochRsiK[k];
  const sd = L.stochRsiD[k];
  const cc = L.cci[k];
  const kk = L.kdjK[k];
  const kd = L.kdjD[k];
  const kj = L.kdjJ[k];
  const ax = L.adx[k];
  const dip = L.diPlus[k];
  const dim = L.diMinus[k];
  const a = L.atr[k];
  const aMa = L.atrMa[k];
  if (![eNow, ePrev, r, sk, sd, cc, kk, kd, kj, ax, dip, dim, a].every(Number.isFinite)) return false;
  if (p.useAtrFilter && (!Number.isFinite(aMa) || !(a > aMa))) return false;
  return (
    r < p.rsiSellLevel &&
    sk < sd &&
    sk < 50 &&
    cc < -p.cciLevel &&
    kk < kd &&
    kj < kd &&
    ax > p.adxThreshold &&
    dim > dip &&
    eNow < ePrev
  );
}

/**
 * Exclusive Strategy: EMA9 VWAP Confluence - Fixed $ Risk & Reward (Pine Script v6).
 */
export function emaVwapConfluence(
  L: LtfCtx,
  i: number,
  regime: Regime,
  s: Settings,
  usedCross?: UsedCross
): { raw: Raw | null; note?: string } {
  const c = L.candles;
  const p = L.pine;
  const x = c[i];
  const atrNow = L.atr[i];
  if (!Number.isFinite(atrNow) || atrNow <= 0 || !(x.c > 0)) return { raw: null };

  const minIdx = Math.max(1, i - p.confirmationBars);
  let lastUp = -1;
  let lastDown = -1;
  for (let k = i; k >= minIdx; k--) {
    if (lastUp < 0 && isCrossUp(L, k)) lastUp = k;
    if (lastDown < 0 && isCrossDown(L, k)) lastDown = k;
    if (lastUp >= 0 && lastDown >= 0) break;
  }

  let side: Side | null = null;
  let crossIdx = -1;
  let note: string | undefined;

  if (lastUp >= 0 && bullConfluenceAt(L, i, p) && (!p.requireHtfTrend || regime === 'TREND_BULL')) {
    const crossTime = c[lastUp].t;
    const alreadyUsed =
      usedCross?.long !== undefined
        ? usedCross.long >= crossTime
        : (() => {
            for (let k = Math.max(WARMUP, lastUp); k < i; k++) {
              if (bullConfluenceAt(L, k, p) && planPineRisk(c[k].c, L.atr[k], p, s).ok) return true;
            }
            return false;
          })();
    if (!alreadyUsed) {
      side = 'LONG';
      crossIdx = lastUp;
    }
  }

  if (!side && lastDown >= 0 && bearConfluenceAt(L, i, p) && (!p.requireHtfTrend || regime === 'TREND_BEAR')) {
    const crossTime = c[lastDown].t;
    const alreadyUsed =
      usedCross?.short !== undefined
        ? usedCross.short >= crossTime
        : (() => {
            for (let k = Math.max(WARMUP, lastDown); k < i; k++) {
              if (bearConfluenceAt(L, k, p) && planPineRisk(c[k].c, L.atr[k], p, s).ok) return true;
            }
            return false;
          })();
    if (!alreadyUsed) {
      side = 'SHORT';
      crossIdx = lastDown;
    }
  }

  if (!side) return { raw: null };

  const plan = planPineRisk(x.c, atrNow, p, s);
  if (!plan.ok) {
    note = plan.reason;
    return { raw: null, note };
  }

  const long = side === 'LONG';
  const entry = x.c;
  const sl = long ? entry - plan.stopDistance : entry + plan.stopDistance;
  const tp = long ? entry + plan.targetDistance : entry - plan.targetDistance;
  const trendAligned = (long && regime === 'TREND_BULL') || (!long && regime === 'TREND_BEAR') ? 1 : 0;

  return {
    raw: {
      strategy: 'EMA9_VWAP_CONFLUENCE',
      side,
      entry,
      sl,
      tp,
      trendAligned,
      qty: plan.qty,
      plannedRiskUsd: plan.plannedRiskUsd,
      rewardUsd: plan.rewardUsd,
      crossTime: c[crossIdx].t,
      leverage: plan.leverage,
      margin: plan.margin,
      notional: plan.notional,
      slPct: plan.slPct,
      estLossUsd: plan.estLossUsd,
      confluence: {
        ema9: L.ema9[i],
        vwap: L.vwap[i],
        rsi: L.rsi[i],
        stochK: L.stochRsiK[i],
        stochD: L.stochRsiD[i],
        cci: L.cci[i],
        kdjK: L.kdjK[i],
        kdjD: L.kdjD[i],
        kdjJ: L.kdjJ[i],
        adx: L.adx[i],
        diPlus: L.diPlus[i],
        diMinus: L.diMinus[i],
        atr: atrNow,
        barsSinceCross: i - crossIdx,
        htfAligned: !!p.requireHtfTrend
      }
    }
  };
}

/** Retained helper for candlestick-pattern unit tests (never invoked by evaluate()). */
export function candleReversal(L: LtfCtx, i: number, regime: Regime, tpR: number): Raw | null {
  const c = L.candles;
  const a = L.atr[i];
  const k = i - 1;
  if (!Number.isFinite(a) || k < 40) return null;
  const pats = detectCandles(c, k);
  for (const bull of [true, false]) {
    if (bull && regime !== 'TREND_BULL' && regime !== 'RANGE') continue;
    if (!bull && regime !== 'TREND_BEAR' && regime !== 'RANGE') continue;
    const table = bull ? BULL_CANDLES : BEAR_CANDLES;
    const id = pats.find((p) => table[p]);
    if (!id) continue;
    const span = table[id];
    const first = k - span + 1;
    let pHi = -Infinity, pLo = Infinity;
    for (let j = first; j <= k; j++) {
      pHi = Math.max(pHi, c[j].h);
      pLo = Math.min(pLo, c[j].l);
    }
    let ref = bull ? -Infinity : Infinity;
    for (let j = Math.max(0, first - 12); j < first; j++) ref = bull ? Math.max(ref, c[j].c) : Math.min(ref, c[j].c);
    const move = bull ? (ref - pLo) / a : (pHi - ref) / a;
    if (move < 1.5) continue;
    let ext = bull ? Infinity : -Infinity;
    for (let j = first - 20; j < first; j++) ext = bull ? Math.min(ext, c[j].l) : Math.max(ext, c[j].h);
    if (bull ? pLo > ext + 0.3 * a : pHi < ext - 0.3 * a) continue;
    const x = c[i];
    if (bull ? !(x.c > pHi && x.c > x.o) : !(x.c < pLo && x.c < x.o)) continue;
    const sl = bull ? pLo - 0.1 * a : pHi + 0.1 * a;
    const risk = Math.abs(x.c - sl);
    if (risk <= 0 || risk > 4 * a) continue;
    return {
      strategy: 'CANDLE_REVERSAL', side: bull ? 'LONG' : 'SHORT', entry: x.c, sl, tp: bull ? x.c + tpR * risk : x.c - tpR * risk,
      trendAligned: regime === 'RANGE' ? 0 : 1, pattern: id, candle: { move },
      drawing: { lines: [[c[first].t, bull ? pLo : pHi, c[i].t, bull ? pLo : pHi]], labels: [{ t: c[first].t, p: bull ? pLo : pHi, text: PATTERN_INFO[id].name }] }
    };
  }
  return null;
}

export interface EvalResult {
  regime: Regime | null;
  adx: number;
  signal: Signal | null;
  note?: string;
}

/**
 * Evaluate ONE closed LTF candle (index i) exclusively using the EMA9 VWAP Confluence strategy.
 */
export function evaluate(
  symbol: string,
  L: LtfCtx,
  i: number,
  H: HtfCtx,
  settings: Settings,
  usedCross?: UsedCross
): EvalResult {
  const c = L.candles;
  if (i < WARMUP || i >= c.length) return { regime: null, adx: NaN, signal: null, note: 'warming up' };
  const closeTime = c[i].t + TF_MS[settings.ltf];
  const hi = htfIndexAt(H, closeTime, TF_MS[settings.htf]);
  const tn: Tune = { ...DEFAULT_TUNE, ...(settings.tune ?? {}) };
  const ri = regimeAt(H, hi, tn.regimeAdx);
  const regime: Regime = ri?.regime ?? 'RANGE';
  const ltfAdx = L.adx[i];

  const { raw, note } = emaVwapConfluence(L, i, regime, settings, usedCross);
  if (!raw) return { regime: ri?.regime ?? null, adx: ri?.adx ?? ltfAdx, signal: null, ...(note ? { note } : {}) };

  const x = c[i];
  const risk = Math.abs(raw.entry - raw.sl);
  const rr = Math.abs(raw.tp - raw.entry) / risk;
  const leverage = raw.leverage!;
  const margin = raw.margin!;
  const notional = raw.notional!;
  const slPct = raw.slPct!;
  const estLossUsd = raw.estLossUsd!;

  const features: Features = {
    atrPct: L.atr[i] / x.c,
    adx: Number.isFinite(ltfAdx) ? ltfAdx : (ri?.adx ?? 20),
    volRatio: L.volMa[i] > 0 ? x.v / L.volMa[i] : 1,
    rr,
    slPct,
    hour: new Date(x.t + TF_MS[settings.ltf]).getUTCHours(),
    trendAligned: raw.trendAligned
  };

  const base = {
    side: raw.side, symbol, entry: raw.entry, sl: raw.sl, tp: raw.tp, rr, leverage, slPct,
    volRatio: features.volRatio, regime
  };
  const scenario = raw.chart
    ? buildChartScenario({ ...base, kind: raw.pattern!, name: CHART_NAME[raw.pattern as keyof typeof CHART_NAME], tf: settings.htf, level: raw.chart.level, height: raw.chart.height })
    : raw.candle
      ? buildCandleScenario({ ...base, kind: raw.pattern!, name: PATTERN_INFO[raw.pattern!].name, tf: settings.ltf, level: raw.entry, height: 0, move: raw.candle.move })
      : buildScenario({
          strategy: raw.strategy,
          side: raw.side,
          symbol,
          regime,
          htf: settings.htf,
          ltf: settings.ltf,
          adx: features.adx,
          entry: raw.entry,
          sl: raw.sl,
          tp: raw.tp,
          rr,
          leverage,
          slPct,
          volRatio: features.volRatio,
          qty: raw.qty,
          plannedRiskUsd: raw.plannedRiskUsd,
          rewardUsd: raw.rewardUsd,
          confluence: raw.confluence
        });

  const patterns = detectCandles(c, i);
  const pread = patterns.length
    ? ` Candlestick read at the trigger: ${patterns.map((p) => PATTERN_INFO[p].name).join(', ')}` +
      (patterns.some((p) => PATTERN_INFO[p].bias === (raw.side === 'LONG' ? 1 : -1)) ? ', which supports the trade.' : patterns.some((p) => PATTERN_INFO[p].bias === (raw.side === 'LONG' ? -1 : 1)) ? ', which partly argues against it, so size discipline matters.' : ', showing some indecision.')
    : '';

  const signal: Signal = {
    id: `${symbol}-${settings.ltf}-${x.t}-${raw.strategy}`,
    symbol,
    side: raw.side,
    strategy: raw.strategy,
    regime,
    ltf: settings.ltf,
    htf: settings.htf,
    time: x.t,
    entry: raw.entry,
    sl: raw.sl,
    tp: raw.tp,
    rr,
    slPct,
    leverage,
    margin,
    notional,
    estLossUsd,
    ...(raw.qty !== undefined ? { qty: raw.qty } : {}),
    ...(raw.plannedRiskUsd !== undefined ? { plannedRiskUsd: raw.plannedRiskUsd } : {}),
    ...(raw.rewardUsd !== undefined ? { rewardUsd: raw.rewardUsd } : {}),
    ...(raw.crossTime !== undefined ? { crossTime: raw.crossTime } : {}),
    scenario: scenario + pread,
    features,
    zone: raw.zone,
    patterns,
    ...(raw.pattern ? { pattern: raw.pattern, patternTf: raw.patternTf ?? settings.ltf } : {}),
    ...(raw.drawing ? { drawing: raw.drawing } : {})
  };
  return { regime: ri?.regime ?? null, adx: ri?.adx ?? features.adx, signal };
}
