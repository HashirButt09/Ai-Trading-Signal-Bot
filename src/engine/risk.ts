import type { PineConfig, RiskPlan, Settings } from './types.js';

const fail = (reason: string, slPct = 0): RiskPlan => ({
  ok: false,
  reason,
  leverage: 0,
  margin: 0,
  notional: 0,
  slPct,
  estLossUsd: 0,
  liqPct: 0
});

/**
 * Picks leverage so that the loss at the stop (price move + round-trip fees + slippage)
 * stays <= maxLossUsd on `marginUsd` of margin.
 *
 *   loss = margin * leverage * (slPct + 2*fee + slippage)
 *   leverage = floor( maxLoss / (margin * (slPct + 2*fee + slippage)) )
 *
 * Leverage is then lowered until the stop is comfortably inside the liquidation price.
 */
export function planRisk(entry: number, sl: number, s: Settings): RiskPlan {
  if (!(entry > 0) || !(sl > 0)) return fail('Invalid prices');
  const slPct = Math.abs(entry - sl) / entry;
  if (!(slPct > 0)) return fail('Zero stop distance');
  if (slPct < s.minSlPct) return fail(`Stop tighter than ${(s.minSlPct * 100).toFixed(2)}% - fees/slippage would dominate`, slPct);

  const costPct = 2 * s.takerFee + s.slippage;
  const perNotional = slPct + costPct;

  let margin = s.marginUsd;
  let lev = Math.floor(s.maxLossUsd / (margin * perNotional));
  lev = Math.min(lev, s.maxLeverage);

  if (lev < 1) {
    // Stop is so wide that even 1x on full margin exceeds the loss cap -> shrink the margin instead
    lev = 1;
    margin = Math.floor((s.maxLossUsd / perNotional) * 100) / 100;
    if (margin < 1) return fail('Stop too wide for the loss cap', slPct);
  }

  const liq = (l: number) => 1 / l - 0.005; // rough isolated-margin liquidation distance
  while (lev > 1 && slPct > 0.6 * liq(lev)) lev--;

  const notional = margin * lev;
  if (notional < 5) return fail('Position below Binance minimum notional (~5 USDT)', slPct);

  return {
    ok: true,
    leverage: lev,
    margin,
    notional,
    slPct,
    estLossUsd: notional * perNotional,
    liqPct: liq(lev)
  };
}

export interface PineRiskPlan extends RiskPlan {
  qty: number;
  stopDistance: number;
  targetDistance: number;
  plannedRiskUsd: number;
  rewardUsd: number;
}

/**
 * Pine Script v6 Fixed $ Risk & Reward sizing:
 *  stopDistance = ATR * atrMultiplier
 *  riskBasedQty = riskUsd / (stopDistance * contractMultiplier * quoteToUsd)
 *  maxLevQty    = (accountBalance * maxLeverage) / (entry * contractMultiplier * quoteToUsd)
 *  qty          = floor(min(riskBasedQty, maxLevQty) / quantityStep) * quantityStep
 *  targetDist   = rewardUsd / (qty * contractMultiplier * quoteToUsd)
 */
export function planPineRisk(entry: number, atrValue: number, pine: PineConfig, s: Settings): PineRiskPlan {
  const failPine = (reason: string, slPct = 0): PineRiskPlan => ({
    ...fail(reason, slPct),
    qty: 0,
    stopDistance: 0,
    targetDistance: 0,
    plannedRiskUsd: 0,
    rewardUsd: 0
  });
  const pointValue = pine.contractMultiplier;
  const quoteToUsd = pine.quoteToUsd;
  if (
    !(entry > 0) ||
    !(atrValue > 0) ||
    !(pointValue > 0) ||
    !(quoteToUsd > 0) ||
    !(pine.accountBalance > 0) ||
    !(pine.riskUsd > 0) ||
    !(pine.rewardUsd > 0) ||
    !(pine.maxLeverage >= 1) ||
    !(pine.quantityStep > 0)
  ) {
    return failPine('Invalid money model inputs');
  }

  const stopDistance = atrValue * pine.atrMultiplier;
  if (!(stopDistance > 0) || stopDistance >= entry) return failPine('Invalid ATR stop distance');
  const slPct = stopDistance / entry;

  const riskPerUnitUsd = stopDistance * pointValue * quoteToUsd;
  const riskBasedQty = riskPerUnitUsd > 0 ? pine.riskUsd / riskPerUnitUsd : NaN;
  const maxNotionalUsd = pine.accountBalance * pine.maxLeverage;
  const maxLevQty = maxNotionalUsd / (entry * pointValue * quoteToUsd);
  const allowedQty = Math.min(riskBasedQty, maxLevQty);
  if (!Number.isFinite(allowedQty) || allowedQty <= 0) return failPine('Invalid quantity', slPct);

  const steps = Math.floor(allowedQty / pine.quantityStep + 1e-12);
  const qty = +(steps * pine.quantityStep).toFixed(8);
  if (!(qty >= pine.quantityStep && qty > 0)) return failPine(`Quantity below step (${pine.quantityStep})`, slPct);

  const plannedRiskUsd = qty * stopDistance * pointValue * quoteToUsd;
  const notional = qty * entry * pointValue * quoteToUsd;
  const leverage = +(notional / pine.accountBalance).toFixed(2);
  const targetDistance = pine.rewardUsd / (qty * pointValue * quoteToUsd);
  if (!(targetDistance > 0) || !(leverage > 0)) return failPine('Invalid target distance', slPct);

  const costPct = 2 * s.takerFee + s.slippage;
  const estLossUsd = plannedRiskUsd + notional * costPct;
  const liqPct = 1 / Math.max(1, leverage) - 0.005;

  return {
    ok: true,
    leverage,
    margin: +(notional / Math.max(1, leverage)).toFixed(2),
    notional,
    slPct,
    estLossUsd,
    liqPct,
    qty,
    stopDistance,
    targetDistance,
    plannedRiskUsd,
    rewardUsd: pine.rewardUsd
  };
}
