import { CHART_TIMEFRAMES, DEFAULT_HTF } from './time.js';

export interface Candle {
  t: number; // open time (ms)
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export type Regime = 'TREND_BULL' | 'TREND_BEAR' | 'RANGE' | 'CHOP';
export type Side = 'LONG' | 'SHORT';
export type StrategyId =
  | 'TREND_FVG_RETEST'
  | 'TREND_EMA_PULLBACK'
  | 'RANGE_SWEEP_RECLAIM'
  | 'CANDLE_REVERSAL'
  | 'CHART_DOUBLE'
  | 'CHART_HEAD_SHOULDERS'
  | 'CHART_TRIANGLE'
  | 'CHART_WEDGE'
  | 'CHART_FLAG'
  | 'CHART_CUP_HANDLE'
  | 'EMA9_VWAP_CONFLUENCE';

export const STRATEGY_LABEL: Record<StrategyId, string> = {
  TREND_FVG_RETEST: 'Trend FVG Retest',
  TREND_EMA_PULLBACK: 'Trend EMA Pullback',
  RANGE_SWEEP_RECLAIM: 'Range Sweep & Reclaim',
  CANDLE_REVERSAL: 'Candlestick Reversal',
  CHART_DOUBLE: 'Double Top / Bottom',
  CHART_HEAD_SHOULDERS: 'Head & Shoulders',
  CHART_TRIANGLE: 'Triangle Breakout',
  CHART_WEDGE: 'Wedge Breakout',
  CHART_FLAG: 'Flag Breakout',
  CHART_CUP_HANDLE: 'Cup & Handle',
  EMA9_VWAP_CONFLUENCE: 'EMA9 VWAP Confluence'
};
export const ALL_STRATEGIES = Object.keys(STRATEGY_LABEL) as StrategyId[];
export const ACTIVE_STRATEGIES: StrategyId[] = ['EMA9_VWAP_CONFLUENCE'];

export function onlyConfluenceEnabled(): Record<StrategyId, boolean> {
  return {
    TREND_FVG_RETEST: false,
    TREND_EMA_PULLBACK: false,
    RANGE_SWEEP_RECLAIM: false,
    CANDLE_REVERSAL: false,
    CHART_DOUBLE: false,
    CHART_HEAD_SHOULDERS: false,
    CHART_TRIANGLE: false,
    CHART_WEDGE: false,
    CHART_FLAG: false,
    CHART_CUP_HANDLE: false,
    EMA9_VWAP_CONFLUENCE: true
  };
}

export interface Features {
  atrPct: number; // ATR / price (fraction)
  adx: number;
  volRatio: number; // trigger candle volume / 20-bar average
  rr: number; // reward:risk
  slPct: number; // stop distance (fraction)
  hour: number; // UTC hour 0-23
  trendAligned: number; // 1 if with HTF trend, 0 if range/counter
}

/** Rule thresholds the AI agent may tune (inside hard bounds). Defaults = the original fixed rules. */
export interface Tune {
  regimeAdx: number; // HTF ADX needed to call a trend
  fvgMaxPos: number; // FVG longs only below this position in the 50-bar range (shorts above 1 - x)
  emaVolMin: number; // EMA pullback trigger candle volume vs 20-bar average
  sweepWickMin: number; // range sweep: rejection wick share of the candle
}
export const DEFAULT_TUNE: Tune = { regimeAdx: 22, fvgMaxPos: 0.65, emaVolMin: 0.8, sweepWickMin: 0.35 };

/** Settings for the exclusive EMA9 VWAP Confluence - Fixed $ Risk & Reward strategy */
export interface PineConfig {
  riskUsd: number;
  rewardUsd: number;
  accountBalance: number;
  maxLeverage: number;
  contractMultiplier: number;
  quoteToUsd: number;
  quantityStep: number;
  rsiLength: number;
  rsiBuyLevel: number;
  rsiSellLevel: number;
  stochRsiLength: number;
  stochSmoothK: number;
  stochSmoothD: number;
  atrLength: number;
  atrMultiplier: number;
  atrMaLength: number;
  useAtrFilter: boolean;
  cciLength: number;
  cciLevel: number;
  kdjLength: number;
  kdjSmoothK: number;
  kdjSmoothD: number;
  adxLength: number;
  adxSmoothing: number;
  adxThreshold: number;
  emaLength: number;
  emaSlopeBars: number;
  confirmationBars: number;
  useEmaExit: boolean;
  requireHtfTrend: boolean;
}

export const DEFAULT_PINE_CONFIG: PineConfig = {
  riskUsd: 1.7,
  rewardUsd: 2.5,
  accountBalance: 100,
  maxLeverage: 10,
  contractMultiplier: 1,
  quoteToUsd: 1,
  quantityStep: 0.001,
  rsiLength: 14,
  rsiBuyLevel: 55,
  rsiSellLevel: 45,
  stochRsiLength: 14,
  stochSmoothK: 3,
  stochSmoothD: 3,
  atrLength: 14,
  atrMultiplier: 1.5,
  atrMaLength: 20,
  useAtrFilter: false,
  cciLength: 20,
  cciLevel: 50,
  kdjLength: 9,
  kdjSmoothK: 3,
  kdjSmoothD: 3,
  adxLength: 14,
  adxSmoothing: 14,
  adxThreshold: 20,
  emaLength: 9,
  emaSlopeBars: 1,
  confirmationBars: 2,
  useEmaExit: false,
  requireHtfTrend: false
};

export const OPTIMAL_PINE_BY_TF: Record<string, { pine: Partial<PineConfig>; summary: string }> = {
  '3m': {
    pine: {
      rewardUsd: 3.4,
      atrMultiplier: 4,
      adxThreshold: 25,
      cciLevel: 50,
      rsiBuyLevel: 55,
      rsiSellLevel: 45,
      confirmationBars: 2,
      useAtrFilter: true,
      useEmaExit: false,
      requireHtfTrend: false
    },
    summary: '321 trades (30 pairs): 44.2% win, PF 1.13, +$42.02 net'
  },
  '5m': {
    pine: {
      rewardUsd: 2.5,
      atrMultiplier: 4,
      adxThreshold: 16,
      cciLevel: 30,
      rsiBuyLevel: 55,
      rsiSellLevel: 45,
      confirmationBars: 2,
      useAtrFilter: false,
      useEmaExit: false,
      requireHtfTrend: true
    },
    summary: '182 trades (30 pairs): 52.7% win, +0.208R, PF 1.42, +$64.95 net'
  },
  '15m': {
    pine: {
      rewardUsd: 1.5,
      atrMultiplier: 3,
      adxThreshold: 20,
      cciLevel: 30,
      rsiBuyLevel: 55,
      rsiSellLevel: 45,
      confirmationBars: 0,
      useAtrFilter: true,
      useEmaExit: false,
      requireHtfTrend: false
    },
    summary: '401 trades (30 pairs): 63.3% win, +0.123R, PF 1.32, +$81.97 net'
  },
  '1h': {
    pine: {
      rewardUsd: 3.4,
      atrMultiplier: 4,
      adxThreshold: 16,
      cciLevel: 80,
      rsiBuyLevel: 53,
      rsiSellLevel: 47,
      confirmationBars: 1,
      useAtrFilter: true,
      useEmaExit: false,
      requireHtfTrend: true
    },
    summary: '196 trades (30 pairs): 53.6% win, +0.507R, PF 2.11, +$167.82 net'
  },
  '4h': {
    pine: {
      rewardUsd: 1.5,
      atrMultiplier: 3.5,
      adxThreshold: 20,
      cciLevel: 30,
      rsiBuyLevel: 53,
      rsiSellLevel: 47,
      confirmationBars: 0,
      useAtrFilter: true,
      useEmaExit: false,
      requireHtfTrend: false
    },
    summary: '70 trades (30 pairs): 72.9% win, +0.340R, PF 2.23, +$40.32 net'
  }
};

export function optimalPineFor(ltf: string, base: PineConfig = DEFAULT_PINE_CONFIG): PineConfig {
  const patch = OPTIMAL_PINE_BY_TF[ltf]?.pine;
  return cleanPineConfig(patch ? { ...base, ...patch } : base);
}

export function cleanPineConfig(raw?: Partial<PineConfig> | null): PineConfig {
  const d = DEFAULT_PINE_CONFIG;
  const r = raw ?? {};
  const num = (v: unknown, def: number, min: number, max = Infinity) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : def;
  const int = (v: unknown, def: number, min: number, max = 500) => Math.round(num(v, def, min, max));
  return {
    riskUsd: num(r.riskUsd, d.riskUsd, 0.01),
    rewardUsd: num(r.rewardUsd, d.rewardUsd, 0.01),
    accountBalance: num(r.accountBalance, d.accountBalance, 1),
    maxLeverage: num(r.maxLeverage, d.maxLeverage, 1, 125),
    contractMultiplier: num(r.contractMultiplier, d.contractMultiplier, 1e-6),
    quoteToUsd: num(r.quoteToUsd, d.quoteToUsd, 1e-6),
    quantityStep: num(r.quantityStep, d.quantityStep, 1e-8),
    rsiLength: int(r.rsiLength, d.rsiLength, 2),
    rsiBuyLevel: num(r.rsiBuyLevel, d.rsiBuyLevel, 1, 99),
    rsiSellLevel: num(r.rsiSellLevel, d.rsiSellLevel, 1, 99),
    stochRsiLength: int(r.stochRsiLength, d.stochRsiLength, 2),
    stochSmoothK: int(r.stochSmoothK, d.stochSmoothK, 1),
    stochSmoothD: int(r.stochSmoothD, d.stochSmoothD, 1),
    atrLength: int(r.atrLength, d.atrLength, 2),
    atrMultiplier: num(r.atrMultiplier, d.atrMultiplier, 0.5, 20),
    atrMaLength: int(r.atrMaLength, d.atrMaLength, 2),
    useAtrFilter: typeof r.useAtrFilter === 'boolean' ? r.useAtrFilter : d.useAtrFilter,
    cciLength: int(r.cciLength, d.cciLength, 2),
    cciLevel: num(r.cciLevel, d.cciLevel, 0, 300),
    kdjLength: int(r.kdjLength, d.kdjLength, 2),
    kdjSmoothK: int(r.kdjSmoothK, d.kdjSmoothK, 1),
    kdjSmoothD: int(r.kdjSmoothD, d.kdjSmoothD, 1),
    adxLength: int(r.adxLength, d.adxLength, 2),
    adxSmoothing: int(r.adxSmoothing, d.adxSmoothing, 2),
    adxThreshold: num(r.adxThreshold, d.adxThreshold, 1, 80),
    emaLength: int(r.emaLength, d.emaLength, 2),
    emaSlopeBars: int(r.emaSlopeBars, d.emaSlopeBars, 1, 20),
    confirmationBars: int(r.confirmationBars, d.confirmationBars, 0, 10),
    useEmaExit: typeof r.useEmaExit === 'boolean' ? r.useEmaExit : d.useEmaExit,
    requireHtfTrend: typeof r.requireHtfTrend === 'boolean' ? r.requireHtfTrend : d.requireHtfTrend
  };
}

export function defaultProfiles(mainLtf = '5m'): ProfileCfg[] {
  return CHART_TIMEFRAMES.filter((tf) => tf !== mainLtf).map((tf) => {
    const patch = OPTIMAL_PINE_BY_TF[tf]?.pine;
    const reward = patch?.rewardUsd ?? DEFAULT_PINE_CONFIG.rewardUsd;
    return {
      id: tf,
      ltf: tf,
      htf: DEFAULT_HTF[tf] ?? '4h',
      enabled: true,
      tuned: patch
        ? {
            tpR: +(reward / DEFAULT_PINE_CONFIG.riskUsd).toFixed(4),
            minSlPct: 0.0015,
            metaThreshold: 0.5,
            tune: { ...DEFAULT_TUNE },
            enabled: onlyConfluenceEnabled(),
            pine: { ...patch }
          }
        : null
    };
  });
}

/** values the daily agent tunes; a second timeframe profile keeps its own copy once the agent tunes it */
export interface TunedParams {
  tpR: number;
  minSlPct: number;
  metaThreshold: number;
  tune: Tune;
  enabled: Record<StrategyId, boolean>;
  pine?: Partial<PineConfig>;
}

/**
 * An extra timeframe bot that runs beside the main one (settings.ltf / settings.htf), with its own
 * journal, AI filter, playbook health and agent. Risk, pairs and your floors are shared.
 */
export interface ProfileCfg {
  id: string; // e.g. '15m' (storage keys get this suffix)
  ltf: string;
  htf: string;
  enabled: boolean;
  tuned?: TunedParams | null; // set by this profile's daily agent; until then it uses the main values
}

export interface Settings {
  maxLossUsd: number; // max loss at stop, incl. estimated costs
  marginUsd: number; // margin per trade
  maxLeverage: number;
  minSlPct: number; // reject stops tighter than this (fraction)
  takerFee: number; // per side (fraction)
  slippage: number; // round trip (fraction)
  tpR: number; // take-profit in R for trend plays
  ltf: string;
  htf: string;
  watchlist: string[];
  enabled: Record<StrategyId, boolean>;
  metaThreshold: number; // min P(win) once model is trained
  metaMinSamples: number;
  pauseMinTrades: number;
  pauseExpectancyR: number;
  notifySound: boolean;
  notifyBrowser: boolean;
  telegramToken: string;
  telegramChatId: string;
  reviewPasscode: string; // app passcode: sent to /api/* so only you can use your server and Gemini quota
  reviewNews: boolean; // let Gemini search recent news when reviewing a signal
  useServer: boolean; // use the always-on server (journal + learning + push) when it is set up
  pushPairs: string[]; // pairs with the bell on for THIS device (mirror of the server's list)
  tune: Tune;
  agentEnabled: boolean; // let the server's AI agent tune settings automatically
  minWinChance: number; // your floor for the AI's estimated win chance (0 = off); the agent cannot lower it
  maxOpenTrades: number; // max simultaneous active trades across all coins
  maxNewPerCandle: number; // max new active trades on a single candle close
  ignoreBefore: number; // also ignore trades resolved before this epoch ms (0 = off)
  ignoreFrom: number; // ignore trades that were open or resolved inside [ignoreFrom, ignoreTo] (0 = off)
  ignoreTo: number;
  profiles: ProfileCfg[]; // extra timeframe bots beside the main one
  pine: PineConfig; // exclusive EMA9 VWAP Confluence strategy settings
  settingsVersion?: number;
  editedAt: number; // when settings were last changed on this device (newer side wins when syncing)
}

export const BUG_DEPLOY_TIME = 1793694732000; // time commit 7ddaa87 was deployed (2026-11-03T08:32:12.000Z)
/** the multi-coin price bug: trades open or closed in this window were scored with other coins' prices */
export const BUG_WINDOW_FROM = 1793662590000; // commit 1c68fc9 (bug introduced)
export const BUG_WINDOW_TO = BUG_DEPLOY_TIME + 10 * 60_000; // commit 7ddaa87 (fix) + time for the deploy

export function parseIgnoreBefore(val?: number | string | Date | null): number {
  if (val === undefined || val === null) return 0;
  if (typeof val === 'number') {
    if (val === 0) return 0;
    return val < 1e11 ? val * 1000 : val;
  }
  if (val instanceof Date) return val.getTime();
  const parsed = Date.parse(String(val));
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * Old versions set ignoreBefore to the fix time, which threw away ALL older (good) history.
 * That value is replaced by the bug window, so only the badly scored trades are skipped.
 */
export function migrateSettings<T extends Partial<Settings>>(s: T): T {
  const out: any = { ...s };
  if (out.ignoreBefore === BUG_DEPLOY_TIME) out.ignoreBefore = 0;
  if (typeof out.ignoreFrom !== 'number') out.ignoreFrom = BUG_WINDOW_FROM;
  if (typeof out.ignoreTo !== 'number') out.ignoreTo = BUG_WINDOW_TO;
  const hadPine = !!out.pine;
  const ltf = typeof out.ltf === 'string' ? out.ltf : '5m';
  if (!out.settingsVersion && !hadPine) {
    out.pine = optimalPineFor(ltf);
    if (!Array.isArray(out.profiles)) out.profiles = defaultProfiles(ltf);
  } else {
    out.pine = cleanPineConfig(out.pine);
  }
  out.settingsVersion = 2;
  // Bot runs exclusively on the single EMA9 VWAP Confluence strategy
  out.enabled = onlyConfluenceEnabled();
  if (!hadPine) {
    out.maxLossUsd = out.pine.riskUsd;
    out.marginUsd = out.pine.accountBalance;
    out.maxLeverage = out.pine.maxLeverage;
    if (typeof out.tpR !== 'number') out.tpR = +(out.pine.rewardUsd / out.pine.riskUsd).toFixed(4);
  }
  return out;
}

/** true when a journal entry must not be used for learning, health, the agent or progress */
export function isIgnored(e: JournalEntry, s?: Partial<Settings> | null): boolean {
  const end = e.resolvedAt ?? e.signal.time;
  if (end < parseIgnoreBefore(s?.ignoreBefore)) return true;
  const from = s?.ignoreFrom ?? BUG_WINDOW_FROM;
  const to = s?.ignoreTo ?? BUG_WINDOW_TO;
  return from > 0 && to > from && e.signal.time <= to && end >= from;
}

export const SYMBOL_ALIASES: Record<string, string> = {
  PEPEUSDT: '1000PEPEUSDT',
  SHIBUSDT: '1000SHIBUSDT',
  BONKUSDT: '1000BONKUSDT',
  FLOKIUSDT: '1000FLOKIUSDT',
  LUNCUSDT: '1000LUNCUSDT',
  SATSUSDT: '1000SATSUSDT',
  RATSUSDT: '1000RATSUSDT',
  CATUSDT: '1000CATUSDT',
  XECUSDT: '1000XECUSDT',
  MOGUSDT: '1000000MOGUSDT',
  BOBUSDT: '1000000BOBUSDT',
  FTMUSDT: 'SUSDT'
};

export function normalizeSymbol(sym: string): string {
  const s = String(sym || '').trim().toUpperCase();
  return SYMBOL_ALIASES[s] || s;
}

export const DEFAULT_WATCHLIST = [
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT', 'POLUSDT', 'LINKUSDT',
  'ADAUSDT', 'AVAXUSDT', 'SUIUSDT', 'NEARUSDT', 'APTUSDT', '1000PEPEUSDT', '1000SHIBUSDT', 'ARBUSDT',
  'OPUSDT', 'TIAUSDT', 'INJUSDT', 'RENDERUSDT', 'FETUSDT', 'SUSDT', 'WIFUSDT', 'AAVEUSDT',
  'UNIUSDT', 'LTCUSDT', 'BCHUSDT', 'DOTUSDT', 'FILUSDT', 'ATOMUSDT'
];

export const DEFAULT_SETTINGS: Settings = {
  maxLossUsd: 1.7,
  marginUsd: 100,
  maxLeverage: 10,
  maxOpenTrades: 2,
  maxNewPerCandle: 1,
  minSlPct: 0.0015,
  takerFee: 0.0004,
  slippage: 0.0005,
  tpR: +(2.5 / 1.7).toFixed(4),
  ltf: '5m',
  htf: '1h',
  watchlist: [...DEFAULT_WATCHLIST],
  enabled: onlyConfluenceEnabled(),
  metaThreshold: 0.5,
  metaMinSamples: 40,
  pauseMinTrades: 25,
  pauseExpectancyR: -0.1,
  notifySound: true,
  notifyBrowser: true,
  telegramToken: '',
  telegramChatId: '',
  reviewPasscode: '',
  reviewNews: false,
  useServer: true,
  pushPairs: [],
  tune: { ...DEFAULT_TUNE },
  agentEnabled: true,
  minWinChance: 0,
  ignoreBefore: 0,
  ignoreFrom: BUG_WINDOW_FROM,
  ignoreTo: BUG_WINDOW_TO,
  profiles: defaultProfiles('5m'),
  pine: optimalPineFor('5m'),
  settingsVersion: 2,
  editedAt: 0
};

export interface RiskPlan {
  ok: boolean;
  reason?: string;
  leverage: number;
  margin: number;
  notional: number;
  slPct: number;
  estLossUsd: number; // loss at stop incl. fees+slippage
  liqPct: number; // approx distance to liquidation
}

export interface Signal {
  id: string;
  symbol: string;
  side: Side;
  strategy: StrategyId;
  regime: Regime;
  ltf: string;
  htf: string;
  time: number; // open time of the trigger candle
  entry: number;
  sl: number;
  tp: number;
  rr: number;
  slPct: number;
  leverage: number;
  margin: number;
  notional: number;
  estLossUsd: number;
  qty?: number;
  plannedRiskUsd?: number;
  rewardUsd?: number;
  crossTime?: number;
  scenario: string;
  features: Features;
  zone?: { top: number; bottom: number };
  pWin?: number;
  patterns?: string[]; // candlestick patterns on the trigger candle (ids from engine/patterns)
  pattern?: string; // the pattern this trade is built on (candlestick or chart pattern id, = Learn page id)
  patternTf?: string; // timeframe the pattern was read on
  drawing?: { lines: [number, number, number, number][]; labels: { t: number; p: number; text: string }[] };
}

export type EntryStatus = 'ACTIVE' | 'FILTERED' | 'PAUSED';
export type Outcome = 'OPEN' | 'WIN' | 'LOSS' | 'EXPIRED';

export interface JournalEntry {
  signal: Signal;
  status: EntryStatus; // ACTIVE = shown to you; others tracked silently so the AI keeps learning
  outcome: Outcome;
  rNet: number; // net R after costs (0 while open)
  resolvedAt?: number;
  barsOpen: number;
  seed?: boolean; // imported from a backtest (not a live signal)
  lastT?: number; // open time of the last candle already applied to this entry
  mfeR?: number; // furthest move in favour, in R (max favourable excursion)
  maeR?: number; // furthest move against, in R (max adverse excursion)
}
