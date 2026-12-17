// Dip rotation for hourly Solana bars: buy relative weakness, size by breadth.
// The first scored hours are spent only watching, so every ranking below is
// built from bars this run actually saw, never from a fitted price level.
// Exposure follows how many symbols are rising over twelve hours: broad
// strength earns a full book, narrow weakness keeps most capital in cash.
// Rebalancing is deliberately infrequent and banded, because each trip pays the
// venue fee plus slippage and hourly noise is mostly mean reversion.

import { createInterface } from 'node:readline';

type AnyMsg = Record<string, any>;

const WAIT_BARS = 6;
const REBALANCE_EVERY = 12;
const HOLD_COUNT = 5;
const MAX_WEIGHT = 0.22;
const TRADE_BAND = 0.04;
const SLIPPAGE_BPS = 1000;

let hello: AnyMsg | null = null;
const logCloses = new Map<string, number[]>();
const latestClose = new Map<string, bigint>();
let peakEquity = 0;
let orderCounter = 0;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function lookbackReturn(symbol: string, hours: number): number {
  const series = logCloses.get(symbol) ?? [];
  if (series.length < 2) return 0;
  const back = Math.min(hours, series.length - 1);
  return series[series.length - 1] - series[series.length - 1 - back];
}

function recentVolatility(symbol: string): number {
  const series = logCloses.get(symbol) ?? [];
  const steps: number[] = [];
  for (let i = Math.max(1, series.length - 12); i < series.length; i++) {
    steps.push(series[i] - series[i - 1]);
  }
  if (steps.length < 3) return 0.01;
  const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
  const variance = steps.reduce((a, b) => a + (b - mean) * (b - mean), 0) / steps.length;
  return Math.sqrt(variance);
}

function dipScore(symbol: string): number {
  // Longer dips count more: a symbol down over a day but stabilising over
  // three hours outranks one that merely slipped in the last hour.
  const weighted =
    -1 * lookbackReturn(symbol, 3) -
    2 * lookbackReturn(symbol, 6) -
    3 * lookbackReturn(symbol, 12) -
    4 * lookbackReturn(symbol, 24);
  return weighted / 10 / (recentVolatility(symbol) + 0.002);
}

function positionValue(symbol: string, qty: bigint): number {
  const meta = hello.symbols.find((s: AnyMsg) => s.symbol === symbol);
  const price = latestClose.get(symbol);
  if (!meta || price === undefined) return 0;
  const scale = 10n ** BigInt(meta.qty_scale + meta.price_scale - hello.capital.quote_scale);
  return Number((qty * price) / scale);
}

function decide(batch: AnyMsg): AnyMsg[] {
  const warmup = Number(hello.warmup_bars ?? 0);
  const age = Number(batch.seq) - warmup;
  const equity = Number(batch.account.equity_quote_units);
  const cash = Number(batch.account.cash_quote_units);
  if (equity > peakEquity) peakEquity = equity;
  if (age < WAIT_BARS) return [];
  if (age !== WAIT_BARS && age % REBALANCE_EVERY !== 0) return [];
  if (equity <= 0) return [];

  const symbols = hello.symbols.map((s: AnyMsg) => s.symbol as string);
  const breadth =
    symbols.filter((s: string) => lookbackReturn(s, 12) > 0).length / symbols.length;
  let exposure = 0.2 + 0.8 * breadth;
  // A deep drawdown from this run's own peak halves the book until the
  // next scheduled rebalance re-reads breadth with fresh bars.
  if (peakEquity > 0 && equity < peakEquity * 0.88) exposure *= 0.5;

  const ranked = [...symbols].sort((a, b) => dipScore(b) - dipScore(a) || (a < b ? -1 : 1));
  const chosen = ranked.slice(0, Math.min(HOLD_COUNT, symbols.length));
  const targetWeight = Math.min(MAX_WEIGHT, exposure / chosen.length);
  const targets = new Map<string, number>();
  for (const s of symbols) targets.set(s, chosen.includes(s) ? targetWeight * equity : 0);

  const held = new Map<string, { qty: bigint; value: number }>();
  for (const p of batch.account.positions) {
    const qty = BigInt(p.qty);
    held.set(p.symbol, { qty, value: positionValue(p.symbol, qty) });
  }

  const minNotional = Number(hello.fees.min_notional_quote_units);
  const orders: AnyMsg[] = [];
  let spendable = cash;
  // Sells go first so rotation proceeds can fund the buys in the same reply;
  // a small haircut keeps the buy side inside cash even after fees.
  for (const s of symbols) {
    const current = held.get(s);
    if (!current || current.qty === 0n) continue;
    const excess = current.value - (targets.get(s) ?? 0);
    if (excess < Math.max(minNotional, TRADE_BAND * equity)) continue;
    const fraction = Math.min(1, excess / current.value);
    const sellQty = fraction >= 0.999 ? current.qty : BigInt(Math.floor(Number(current.qty) * fraction));
    if (sellQty === 0n) continue;
    orders.push({
      side: 'sell',
      client_id: `dip-${orderCounter++}`,
      symbol: s,
      qty: sellQty.toString(),
      max_slippage_bps: SLIPPAGE_BPS,
    });
    spendable += excess * 0.99;
  }
  for (const s of chosen) {
    const currentValue = held.get(s)?.value ?? 0;
    const shortfall = (targets.get(s) ?? 0) - currentValue;
    if (shortfall < Math.max(minNotional, TRADE_BAND * equity)) continue;
    const spend = Math.min(shortfall, spendable * 0.97);
    if (spend < minNotional) continue;
    orders.push({
      side: 'buy',
      client_id: `dip-${orderCounter++}`,
      symbol: s,
      notional_quote_units: String(Math.floor(spend)),
      max_slippage_bps: SLIPPAGE_BPS,
    });
    spendable -= spend;
  }
  return orders.slice(0, Number(hello.caps.max_orders_per_bar));
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  const msg = JSON.parse(line) as AnyMsg;
  if (msg.type === 'hello') {
    hello = msg;
    for (const s of msg.symbols) logCloses.set(s.symbol, []);
  } else if (msg.type === 'batch' && hello) {
    for (const bar of msg.bars) {
      const meta = hello.symbols.find((s: AnyMsg) => s.symbol === bar.symbol);
      if (!meta) continue;
      const close = BigInt(bar.c);
      latestClose.set(bar.symbol, close);
      const price = Number(close) / 10 ** meta.price_scale;
      if (price > 0) logCloses.get(bar.symbol)?.push(Math.log(price));
    }
    const orders = decide(msg);
    process.stdout.write(JSON.stringify({ type: 'reply', seq: msg.seq, orders }) + '\n');
  } else if (msg.type === 'done') {
    break;
  }
}
