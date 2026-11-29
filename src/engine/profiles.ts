/**
 * Timeframe profiles: the main bot (settings.ltf / settings.htf, stored under the original keys) plus
 * extra bots such as 15m / 4h. Each profile learns only from its own trades.
 */
import { cleanPineConfig, DEFAULT_TUNE, onlyConfluenceEnabled, type PineConfig, type ProfileCfg, type Settings, type TunedParams } from './types.js';
import { TF_MS } from './time.js';

export const MAIN = 'main';

const STRATEGY_PINE_KEYS: (keyof PineConfig)[] = [
  'rewardUsd', 'atrMultiplier', 'useAtrFilter', 'useEmaExit', 'requireHtfTrend',
  'adxThreshold', 'cciLevel', 'confirmationBars', 'rsiBuyLevel', 'rsiSellLevel', 'emaSlopeBars'
];

function mergeStrategyPine(base: PineConfig, patch?: Partial<PineConfig> | null): PineConfig {
  if (!patch) return base;
  const picked: Partial<PineConfig> = {};
  for (const k of STRATEGY_PINE_KEYS) {
    if (patch[k] !== undefined) (picked as any)[k] = patch[k];
  }
  return cleanPineConfig({ ...base, ...picked });
}

export interface ProfileInfo {
  id: string;
  ltf: string;
  htf: string;
  label: string; // "5m / 1h"
}

const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{1,8}$/.test(id) && id !== MAIN;

/** keep only well-formed extra profiles (at most 5, unique, real timeframes, not the main timeframe) */
export function cleanProfiles(list: unknown, mainLtf: string): ProfileCfg[] {
  const out: ProfileCfg[] = [];
  for (const p of Array.isArray(list) ? list : []) {
    if (!p || !validId(p.id) || !TF_MS[p.ltf] || !TF_MS[p.htf] || TF_MS[p.htf] <= TF_MS[p.ltf]) continue;
    if (p.ltf === mainLtf || out.some((q) => q.id === p.id || q.ltf === p.ltf)) continue;
    const t = p.tuned;
    const tuned: TunedParams | null =
      t && typeof t.tpR === 'number' && typeof t.minSlPct === 'number' && typeof t.metaThreshold === 'number' && t.enabled && typeof t.enabled === 'object'
        ? { tpR: t.tpR, minSlPct: t.minSlPct, metaThreshold: t.metaThreshold, tune: { ...DEFAULT_TUNE, ...(t.tune ?? {}) }, enabled: onlyConfluenceEnabled(), ...(t.pine ? { pine: { ...t.pine } } : {}) }
        : null;
    out.push({ id: p.id, ltf: p.ltf, htf: p.htf, enabled: p.enabled !== false, tuned });
    if (out.length >= 5) break;
  }
  return out;
}

/** every profile that runs: main first, then enabled extras */
export function profileList(s: Settings): ProfileInfo[] {
  const main: ProfileInfo = { id: MAIN, ltf: s.ltf, htf: s.htf, label: `${s.ltf} / ${s.htf}` };
  const extra = cleanProfiles(s.profiles, s.ltf)
    .filter((p) => p.enabled)
    .map((p) => ({ id: p.id, ltf: p.ltf, htf: p.htf, label: `${p.ltf} / ${p.htf}` }));
  return [main, ...extra];
}

export const hasProfile = (s: Settings, id: string) => profileList(s).some((p) => p.id === id);

/**
 * The settings a profile actually runs with: shared risk, pairs, floors and learning rules, its own
 * timeframes, and (once its agent has tuned it) its own tuned values.
 */
export function settingsFor(s: Settings, id: string): Settings {
  if (!id || id === MAIN) {
    if (s.pine && s.enabled?.EMA9_VWAP_CONFLUENCE && !s.enabled?.TREND_FVG_RETEST) return s;
    return { ...s, pine: cleanPineConfig(s.pine), enabled: onlyConfluenceEnabled() };
  }
  const basePine = cleanPineConfig(s.pine);
  const p = cleanProfiles(s.profiles, s.ltf).find((x) => x.id === id);
  if (!p) return { ...s, pine: basePine, enabled: onlyConfluenceEnabled() };
  const t = p.tuned;
  return {
    ...s,
    ltf: p.ltf,
    htf: p.htf,
    pine: mergeStrategyPine(basePine, t?.pine),
    enabled: onlyConfluenceEnabled(),
    ...(t ? { tpR: t.tpR, minSlPct: t.minSlPct, metaThreshold: t.metaThreshold, tune: { ...t.tune } } : {})
  };
}

/** write tuned values back: main -> the shared settings, extra profile -> its own copy */
export function withTuned(s: Settings, id: string, t: TunedParams): Settings {
  const en = onlyConfluenceEnabled();
  if (!id || id === MAIN) {
    const base = cleanPineConfig(s.pine);
    return {
      ...s,
      tpR: t.tpR,
      minSlPct: t.minSlPct,
      metaThreshold: t.metaThreshold,
      tune: { ...t.tune },
      enabled: en,
      ...(t.pine
        ? {
            pine: cleanPineConfig({
              ...base,
              adxThreshold: t.pine.adxThreshold ?? base.adxThreshold,
              cciLevel: t.pine.cciLevel ?? base.cciLevel,
              confirmationBars: t.pine.confirmationBars ?? base.confirmationBars,
              rsiBuyLevel: t.pine.rsiBuyLevel ?? base.rsiBuyLevel,
              rsiSellLevel: t.pine.rsiSellLevel ?? base.rsiSellLevel
            })
          }
        : {})
    };
  }
  return {
    ...s,
    profiles: cleanProfiles(s.profiles, s.ltf).map((p) =>
      p.id === id
        ? { ...p, tuned: { ...t, tune: { ...t.tune }, enabled: en, ...((t.pine || p.tuned?.pine) ? { pine: { ...(p.tuned?.pine ?? {}), ...(t.pine ?? {}) } } : {}) } }
        : p
    )
  };
}

/** storage key of a profile: the main bot keeps the original keys so nothing existing moves */
export const pkey = (base: string, id: string) => (!id || id === MAIN ? base : `${base}:${id}`);

export const profileLabel = (s: Settings, id: string) => profileList(s).find((p) => p.id === id)?.label ?? `${s.ltf} / ${s.htf}`;
