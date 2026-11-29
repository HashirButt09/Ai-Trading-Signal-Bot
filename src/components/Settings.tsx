import { Fragment, useState } from 'react';
import { DEFAULT_PINE_CONFIG, DEFAULT_SETTINGS, DEFAULT_TUNE, defaultProfiles, onlyConfluenceEnabled, OPTIMAL_PINE_BY_TF, optimalPineFor, type PineConfig, type Settings as S, type Signal } from '../engine/types';
import { CHART_TIMEFRAMES, DEFAULT_HTF, HTF_OPTIONS, LTF_OPTIONS } from '../engine/time';
import { alertSignal, unlockAlerts } from '../lib/notify';
import type { Scanner } from '../lib/scanner';
import { sendTestPush, setAlertPairs } from '../lib/push';
import { pushApi } from '../lib/server';

function ago(t: number, now: number) {
  if (!t) return 'never';
  const s = Math.max(0, Math.round((now - t) / 1000));
  return s < 90 ? `${s}s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${(s / 3600).toFixed(1)} h ago`;
}

function ServerCard({ value, onChange, scanner }: { value: S; onChange: (s: S) => void; scanner: Scanner }) {
  const [msg, setMsg] = useState('');
  const [vars, setVars] = useState<Record<string, string> | null>(null);
  const srv = scanner.server;
  const genKeys = async () => {
    try {
      const r = await pushApi<{ vars: Record<string, string> }>(value.reviewPasscode, { action: 'genkeys' });
      setVars(r.vars);
    } catch (e: any) {
      setMsg(e?.message ?? String(e));
    }
  };
  const i = srv.info;
  const now = i?.now ?? Date.now();
  const stale = i ? now - i.status.lastScan > 3 * 60_000 + (({ '1m': 1, '3m': 3, '5m': 5, '15m': 15, '30m': 30 } as Record<string, number>)[value.ltf] ?? 5) * 60_000 : false;
  const Row = ({ k, ok, children }: { k: string; ok?: boolean; children: React.ReactNode }) => (
    <>
      <b>{k}</b>
      <span className={ok === undefined ? '' : ok ? 'ok-t' : 'bad-t'}>{children}</span>
    </>
  );
  return (
    <div className="card form">
      <div className="label">Server (24/7 scanning, learning and phone alerts)</div>
      <label className="check"><input type="checkbox" checked={value.useServer} onChange={(e) => onChange({ ...value, useServer: e.target.checked })} /> Use the always-on server when it is set up</label>
      <div className="grid3">
        <label className="field"><span>App passcode</span><input type="password" value={value.reviewPasscode} onChange={(e) => onChange({ ...value, reviewPasscode: e.target.value.trim() })} /><em>Must equal APP_PASSCODE in Vercel (also used for the Gemini review)</em></label>
      </div>
      <div className="kv" style={{ margin: '6px 0' }}>
        <Row k="Status" ok={srv.mode === 'on' ? true : srv.mode === 'error' ? false : undefined}>
          {srv.mode === 'on' ? 'Connected. Signals and learning come from the server.' : srv.mode === 'connecting' ? 'Connecting…' : srv.mode === 'error' ? srv.error : 'Not used. Scanning happens only while this app is open.'}
        </Row>
        {srv.mode === 'on' && i && (
          <>
            <Row k="Last server scan" ok={!stale && i.status.lastScan > 0}>
              {ago(i.status.lastScan, now)}
              {(stale || !i.status.lastScan) && ' (the pinger is not calling /api/scan every minute: see README step 4)'}
              {Object.entries(i.status.profiles ?? {}).map(([id, ps]) => (
                <span key={id} className="muted"> · {id} bot: {ps.lastScan ? ago(ps.lastScan, now) : 'not yet'}{ps.lastError ? ` (${ps.lastError})` : ''}</span>
              ))}
            </Row>
            <Row k="Pinger secret" ok={i.cron}>{i.cron ? 'CRON_SECRET set' : 'CRON_SECRET missing in Vercel (use Create push keys below)'}</Row>
            <Row k="Push keys" ok={i.vapid}>{i.vapid ? 'VAPID keys set' : 'Missing. Tap Create push keys below, add them in Vercel, redeploy.'}</Row>
            <Row k="Journal on server">{scanner.journal.length} signals, model {scanner.model ? `trained on ${scanner.model.n}` : 'not trained yet'}</Row>
            <Row k="Alerts on this device">{value.pushPairs.length ? value.pushPairs.join(', ') : 'none (tap a bell next to a pair on the Live tab)'}</Row>
            <Row k="Devices / pushes sent">{i.devices} / {i.pushed}</Row>
            {i.status.lastError && <Row k="Last problem" ok={false}>{i.status.lastError}</Row>}
            {srv.error && <Row k="Note" ok={false}>{srv.error}</Row>}
          </>
        )}
      </div>
      <div className="row gap wrap">
        <button className="btn small" onClick={() => void scanner.connectServer()}>Reconnect</button>
        {srv.mode === 'on' && (
          <>
            {i && !i.vapid && <button className="btn small primary" onClick={genKeys}>Create push keys</button>}
            <button className="btn small" onClick={async () => { try { await sendTestPush(value.reviewPasscode); setMsg('Test notification sent. It should appear within a few seconds.'); } catch (e: any) { setMsg(e?.message ?? String(e)); } }}>Send test notification</button>
            <button className="btn small danger" disabled={!value.pushPairs.length} onClick={async () => { try { await setAlertPairs(value.reviewPasscode, '', []); onChange({ ...value, pushPairs: [] }); setMsg('All alerts turned off on this device.'); } catch (e: any) { setMsg(e?.message ?? String(e)); } }}>Turn off all alerts on this device</button>
          </>
        )}
      </div>
      {msg && <div className="muted small">{msg}</div>}
      {vars && (
        <div className="scenario small" style={{ marginTop: 8 }}>
          <div style={{ marginBottom: 6 }}>Add each of these in Vercel → Project → Settings → Environment Variables (name, then value). Put your own email in VAPID_SUBJECT. Then redeploy. These keys are shown only now and are not saved anywhere else.</div>
          <div className="kv mono">
            {Object.entries(vars).map(([k, v]) => (
              <Fragment key={k}><b>{k}</b><span style={{ wordBreak: 'break-all', userSelect: 'all' }}>{v}</span></Fragment>
            ))}
          </div>
          <button className="btn small" style={{ marginTop: 8 }} onClick={() => void navigator.clipboard?.writeText(Object.entries(vars).map(([k, v]) => `${k}=${v}`).join('\n')).then(() => setMsg('Copied.'))}>Copy all</button>
        </div>
      )}
      <em className="muted small">Settings you change here (pairs, timeframes, risk, playbooks, AI) are sent to the server automatically, so it scans exactly what you see.</em>
    </div>
  );
}

/** epoch ms <-> value of a datetime-local input (your local time); empty = 0 (off) */
const toLocal = (ms: number) => {
  if (!ms) return '';
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (v: string) => (v ? new Date(v).getTime() || 0 : 0);

export function Settings({ value, onChange, scanner }: { value: S; onChange: (s: S) => void; scanner: Scanner }) {
  const [wl, setWl] = useState(value.watchlist.join(', '));
  const [note, setNote] = useState('');
  const pine = value.pine ?? DEFAULT_PINE_CONFIG;
  const set = <K extends keyof S>(k: K, v: S[K]) => onChange({ ...value, [k]: v });
  const setPine = <K extends keyof PineConfig>(k: K, v: PineConfig[K]) => {
    const nextPine = { ...pine, [k]: v };
    onChange({
      ...value,
      enabled: onlyConfluenceEnabled(),
      pine: nextPine,
      ...(k === 'riskUsd' && typeof v === 'number' && Number.isFinite(v) ? { maxLossUsd: v, tpR: +(nextPine.rewardUsd / Math.max(0.01, v)).toFixed(4) } : {}),
      ...(k === 'rewardUsd' && typeof v === 'number' && Number.isFinite(v) ? { tpR: +(v / Math.max(0.01, nextPine.riskUsd)).toFixed(4) } : {}),
      ...(k === 'accountBalance' && typeof v === 'number' && Number.isFinite(v) ? { marginUsd: v } : {}),
      ...(k === 'maxLeverage' && typeof v === 'number' && Number.isFinite(v) ? { maxLeverage: v } : {})
    });
  };
  const numField = (k: keyof S, label: string, step: number, hint?: string, scale = 1) => (
    <label className="field">
      <span>{label}</span>
      <input type="number" step={step} value={+((value[k] as number) * scale).toFixed(6)} onChange={(e) => { const v = parseFloat(e.target.value); if (isFinite(v)) set(k, (v / scale) as never); }} />
      {hint && <em>{hint}</em>}
    </label>
  );
  const pineNum = (k: keyof PineConfig, label: string, step: number, hint?: string, min?: number, max?: number) => (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={pine[k] as number}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (isFinite(v)) setPine(k, v as never);
        }}
      />
      {hint && <em>{hint}</em>}
    </label>
  );

  const test = async () => {
    const res = await unlockAlerts();
    const sample = { id: 'test', symbol: 'TESTUSDT', side: 'LONG', strategy: 'EMA9_VWAP_CONFLUENCE', ltf: value.ltf, entry: 1, sl: 0.99, tp: 1.015, rr: 1.47, slPct: 0.01, leverage: 4, margin: 100, qty: 170, plannedRiskUsd: pine.riskUsd, rewardUsd: pine.rewardUsd, estLossUsd: pine.riskUsd, scenario: 'Test alert from Signal Terminal.' } as unknown as Signal;
    await alertSignal(sample, value);
    setNote(`Test sent. Notifications: ${res}`);
  };

  return (
    <div className="page">
      <ServerCard value={value} onChange={onChange} scanner={scanner} />
      <div className="card form">
        <div className="label">Risk, Reward &amp; Position Sizing (Fixed $ Model)</div>
        <div className="grid3">
          {pineNum('riskUsd', 'Maximum Planned Loss ($)', 0.05, 'Target dollar risk per trade at stop loss (default $1.70)', 0.01)}
          {pineNum('rewardUsd', 'Take Profit ($)', 0.05, 'Fixed dollar profit target per trade (default $2.50)', 0.01)}
          {pineNum('accountBalance', 'Account Balance ($)', 1, 'Used to calculate estimated leverage (default $100)', 1)}
          {pineNum('maxLeverage', 'Maximum Allowed Leverage', 0.5, 'Check your pair’s max on Binance (default 10x)', 1, 125)}
          {pineNum('atrMultiplier', 'ATR Stop Multiplier', 0.1, 'Stop distance = ATR(14) × multiplier (default 1.5)', 0.5)}
          {pineNum('quantityStep', 'Minimum Quantity Step', 0.001, 'Quantity rounded down to this step (default 0.001)', 0.00000001)}
          {pineNum('contractMultiplier', 'Contract Multiplier', 0.1, undefined, 0.000001)}
          {pineNum('quoteToUsd', 'Quote Currency to USD', 0.0001, undefined, 0.000001)}
          {numField('maxOpenTrades', 'Max open trades', 1, 'Max simultaneous active positions across all coins')}
          {numField('maxNewPerCandle', 'Max new trades per candle', 1, 'Max new active trades on a single candle close')}
          {numField('takerFee', 'Taker fee per side (%)', 0.005, 'Binance futures default 0.04%', 100)}
          {numField('slippage', 'Slippage round trip (%)', 0.005, undefined, 100)}
        </div>
      </div>

      <div className="card form">
        <div className="label">Timeframes</div>
        <div className="grid3">
          <label className="field">
            <span>Execution timeframe</span>
            <select
              value={value.ltf}
              onChange={(e) => {
                const nextLtf = e.target.value;
                onChange({
                  ...value,
                  ltf: nextLtf,
                  htf: DEFAULT_HTF[nextLtf] ?? value.htf,
                  profiles: (value.profiles ?? []).filter((p) => p.ltf !== nextLtf)
                });
              }}
            >
              {LTF_OPTIONS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Regime / bias timeframe</span>
            <select value={value.htf} onChange={(e) => set('htf', e.target.value)}>
              {HTF_OPTIONS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
        </div>
        <div className="muted small" style={{ marginTop: 8 }}>Extra timeframe bots (each with its own journal, AI filter, health and agent; needs the server):</div>
        <div className="row gap wrap" style={{ marginTop: 4 }}>
          {CHART_TIMEFRAMES.filter((tf) => tf !== value.ltf).map((tf) => {
            const htf = DEFAULT_HTF[tf] ?? '4h';
            const existing = (value.profiles ?? []).find((x) => x.id === tf || x.ltf === tf);
            const active = !!existing?.enabled;
            const toggle = (on: boolean) => {
              const rest = (value.profiles ?? []).filter((x) => x.id !== tf && x.ltf !== tf);
              const patch = OPTIMAL_PINE_BY_TF[tf]?.pine;
              const next = existing
                ? { ...existing, enabled: on }
                : {
                    id: tf,
                    ltf: tf,
                    htf,
                    enabled: on,
                    tuned: patch
                      ? {
                          tpR: +((patch.rewardUsd ?? pine.rewardUsd) / Math.max(0.01, pine.riskUsd)).toFixed(4),
                          minSlPct: value.minSlPct,
                          metaThreshold: value.metaThreshold,
                          tune: { ...DEFAULT_TUNE },
                          enabled: onlyConfluenceEnabled(),
                          pine: { ...patch }
                        }
                      : null
                  };
              onChange({ ...value, profiles: [...rest, next] });
            };
            return (
              <label key={tf} className="check" style={{ margin: '4px 10px 4px 0' }}>
                <input type="checkbox" checked={active} onChange={(e) => toggle(e.target.checked)} />
                {tf} / {htf}
              </label>
            );
          })}
        </div>
        <div className="row gap wrap" style={{ marginTop: 4, marginBottom: 4 }}>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              const opt = optimalPineFor(value.ltf, pine);
              onChange({
                ...value,
                pine: opt,
                tpR: +(opt.rewardUsd / Math.max(0.01, opt.riskUsd)).toFixed(4),
                profiles: defaultProfiles(value.ltf)
              });
              setNote(`Enabled all 5 timeframes with optimal settings (main ${value.ltf}).`);
            }}
          >
            Enable all 5 timeframes (optimal settings)
          </button>
        </div>
        <em className="muted small">
          All bots share your risk, balance, leverage and watchlist; each extra timeframe runs its own optimal rules. Switch between bots at the top of Live, Trades and AI &amp; journal.
        </em>
        <label className="field">
          <span>Watchlist (Binance USDT-M futures symbols, comma separated)</span>
          <textarea rows={3} value={wl} onChange={(e) => setWl(e.target.value)} onBlur={() => set('watchlist', [...new Set(wl.split(/[\s,]+/).map((x) => x.trim().toUpperCase()).filter(Boolean))].slice(0, 100))} />
          <em>Up to 100 pairs. The scanner tracks and generates trades across all pairs listed here.</em>
        </label>
        <div className="row gap wrap" style={{ marginTop: 6 }}>
          <button type="button" className="btn small" onClick={() => { set('watchlist', DEFAULT_SETTINGS.watchlist.slice(0, 10)); setWl(DEFAULT_SETTINGS.watchlist.slice(0, 10).join(', ')); }}>Top 10</button>
          <button type="button" className="btn small" onClick={() => { set('watchlist', DEFAULT_SETTINGS.watchlist.slice(0, 30)); setWl(DEFAULT_SETTINGS.watchlist.slice(0, 30).join(', ')); }}>Top 30</button>
          <button type="button" className="btn small" onClick={() => { set('watchlist', DEFAULT_SETTINGS.watchlist); setWl(DEFAULT_SETTINGS.watchlist.join(', ')); }}>Top 30 Active</button>
        </div>
      </div>

      <div className="card form">
        <div className="label">Active Strategy: EMA9 VWAP Confluence (Exclusive)</div>
        <div className="muted small" style={{ marginBottom: 6 }}>
          Only the <b>EMA9 VWAP Confluence - Fixed $ Risk &amp; Reward</b> strategy is active. Signals wait for closed candles and require EMA9/Session VWAP (ohlc4) crossover + RSI + Stoch RSI + CCI + KDJ + ADX/DMI + EMA slope confirmation.
        </div>
        <div className="grid3">
          {pineNum('emaLength', 'EMA Length', 1, undefined, 2)}
          {pineNum('emaSlopeBars', 'EMA Slope Lookback', 1, undefined, 1)}
          {pineNum('confirmationBars', 'Confirmation Window After Cross', 1, '0 to 10 bars (default 2)', 0, 10)}
          {pineNum('rsiLength', 'RSI Length', 1, undefined, 2)}
          {pineNum('rsiBuyLevel', 'RSI Buy Level', 1, undefined, 1, 99)}
          {pineNum('rsiSellLevel', 'RSI Sell Level', 1, undefined, 1, 99)}
          {pineNum('stochRsiLength', 'Stoch RSI Length', 1, undefined, 2)}
          {pineNum('stochSmoothK', 'Stoch RSI Smooth K', 1, undefined, 1)}
          {pineNum('stochSmoothD', 'Stoch RSI Smooth D', 1, undefined, 1)}
          {pineNum('cciLength', 'CCI Length', 1, undefined, 2)}
          {pineNum('cciLevel', 'CCI Confirmation Level', 5, undefined, 0)}
          {pineNum('kdjLength', 'KDJ Length', 1, undefined, 2)}
          {pineNum('kdjSmoothK', 'KDJ Smooth K', 1, undefined, 1)}
          {pineNum('kdjSmoothD', 'KDJ Smooth D', 1, undefined, 1)}
          {pineNum('adxLength', 'ADX Length', 1, undefined, 2)}
          {pineNum('adxSmoothing', 'ADX Smoothing', 1, undefined, 2)}
          {pineNum('adxThreshold', 'Minimum ADX', 1, undefined, 1, 80)}
          {pineNum('atrLength', 'ATR Length', 1, undefined, 2)}
          {pineNum('atrMaLength', 'ATR Average Length', 1, undefined, 2)}
        </div>
        <label className="check">
          <input type="checkbox" checked={pine.useAtrFilter} onChange={(e) => setPine('useAtrFilter', e.target.checked)} />
          Require ATR Above Average
        </label>
        <label className="check">
          <input type="checkbox" checked={pine.useEmaExit} onChange={(e) => setPine('useEmaExit', e.target.checked)} />
          Allow Early EMA9 Exit
        </label>
        <label className="check">
          <input type="checkbox" checked={pine.requireHtfTrend} onChange={(e) => setPine('requireHtfTrend', e.target.checked)} />
          Require Higher-Timeframe Trend Alignment ({value.htf})
        </label>
        {OPTIMAL_PINE_BY_TF[value.ltf] && (
          <div className="row gap wrap" style={{ margin: '6px 0' }}>
            <button
              type="button"
              className="btn small"
              onClick={() => {
                const opt = optimalPineFor(value.ltf, pine);
                onChange({ ...value, pine: opt, tpR: +(opt.rewardUsd / Math.max(0.01, opt.riskUsd)).toFixed(4) });
                setNote(`Applied optimal ${value.ltf} strategy settings.`);
              }}
            >
              Load optimal settings for {value.ltf}
            </button>
            <span className="muted small">30-pair verified ({value.ltf}): {OPTIMAL_PINE_BY_TF[value.ltf].summary}</span>
          </div>
        )}
        <em className="muted small">The daily AI agent may tune the AI filter threshold and ADX/CCI/RSI/confirmation-window bounds; it never touches your risk, balance, leverage, timeframes or pairs.</em>
      </div>

      <div className="card form">
        <div className="label">Minimum win chance (your floor)</div>
        <div className="seg" role="radiogroup" aria-label="Minimum win chance">
          {[0, 0.55, 0.6, 0.65, 0.7].map((v) => (
            <button key={v} className={(value.minWinChance ?? 0) === v ? 'on' : ''} onClick={() => set('minWinChance', v)}>{v ? `${Math.round(v * 100)}%` : 'Off'}</button>
          ))}
        </div>
        <em className="muted small">
          Only show signals the AI rates at least this likely to win. Higher = fewer signals. It works once the AI has learned from enough trades, and the daily agent can never lower it.
          A higher win chance usually comes with smaller targets or fewer trades; judge it by the average R, not the win rate alone. Journal → AI filter shows how often signals rated at this level really won.
        </em>
      </div>

      <div className="card form">
        <div className="label">AI learning</div>
        <div className="grid3">
          {numField('metaThreshold', 'Block setups with P(win) below', 0.01, 'Applies once the AI has enough samples')}
          {numField('metaMinSamples', 'Samples needed before filtering', 5)}
          {numField('pauseMinTrades', 'Auto-pause check after N trades', 5)}
          {numField('pauseExpectancyR', 'Pause playbook if expectancy below (R)', 0.05)}
          <label className="field">
            <span>Ignore trades from</span>
            <input type="datetime-local" value={toLocal(value.ignoreFrom)} onChange={(e) => set('ignoreFrom', fromLocal(e.target.value))} />
          </label>
          <label className="field">
            <span>Ignore trades until</span>
            <input type="datetime-local" value={toLocal(value.ignoreTo)} onChange={(e) => set('ignoreTo', fromLocal(e.target.value))} />
            <em>Trades that were open or closed in this window are skipped by learning, auto-pause, the agent and the progress card (default: the multi-coin price bug, 2-3 Nov). Clear both to use every trade.</em>
          </label>
        </div>
      </div>

      <div className="card form">
        <div className="label">AI review (Gemini, advisory only)</div>
        <em className="muted small">Uses the app passcode from the Server section above.</em>
        <label className="check"><input type="checkbox" checked={value.reviewNews} onChange={(e) => set('reviewNews', e.target.checked)} /> Also check recent news for the pair (uses Google Search grounding; slower)</label>
        <em className="muted small">The Gemini key lives only in Vercel environment variables, never in this app. The review cannot change entry, stop, target or leverage. Locally it needs <code>npx vercel dev</code>.</em>
      </div>

      <div className="card form">
        <div className="label">Alerts</div>
        <label className="check"><input type="checkbox" checked={value.notifySound} onChange={(e) => set('notifySound', e.target.checked)} /> Sound</label>
        <label className="check"><input type="checkbox" checked={value.notifyBrowser} onChange={(e) => set('notifyBrowser', e.target.checked)} /> Browser notification while the app is open (without the server)</label>
        <em className="muted small">With the server connected, use the bell next to each pair instead: those alerts arrive even when the app is closed. Sound plays for belled pairs while the app is open.</em>
        <div className="grid3">
          <label className="field"><span>Telegram bot token (optional)</span><input type="password" value={value.telegramToken} onChange={(e) => set('telegramToken', e.target.value.trim())} /></label>
          <label className="field"><span>Telegram chat id (optional)</span><input value={value.telegramChatId} onChange={(e) => set('telegramChatId', e.target.value.trim())} /></label>
        </div>
        <em className="muted small">Without the server, Telegram credentials stay in this browser. With the server connected they are stored on your server too, so it can message you for every signal on every pair while the app is closed.</em>
        <div className="row gap" style={{ marginTop: 8 }}>
          <button className="btn" onClick={test}>Enable &amp; send test alert</button>
          <button className="btn" onClick={() => { onChange({ ...DEFAULT_SETTINGS, reviewPasscode: value.reviewPasscode, pushPairs: value.pushPairs }); setWl(DEFAULT_SETTINGS.watchlist.join(', ')); }}>Reset to defaults</button>
        </div>
        {note && <div className="muted small">{note}</div>}
      </div>
    </div>
  );
}
