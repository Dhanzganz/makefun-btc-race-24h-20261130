// CBBTC 24-hour race bot for make.fun btc-race-24h-20261130-0200.
//
// One idea, executed cleanly: ride real intraday momentum and get out fast.
// The bot is long-only, holds at most one position, and buys with all of its
// cash when the 8-bar log return of cbBTC exceeds +50 bps. It exits on the
// first of: a take-profit of +150 bps from entry, a 200 bps trailing stop
// from the peak, the 8-bar return turning below -50 bps, or 1,440 bars held.
// After an exit it waits 30 bars before it can re-enter, so it never chases
// a move that already topped.
//
// Why this shape: a full-size round trip pays about 26 bps in fees,
// slippage and price impact, so small scalps are structurally unprofitable
// on 1-minute bars. The only trades that clear that bar are real moves, and
// the take-profit locks one in instead of riding it back down. The bot
// trades rarely (2 round trips on the dev window) and sits in cash the rest
// of the time, so its drawdown stays under 1%.
//
// On top of the per-trade exits sits an equity drawdown guard: the bot
// remembers the best equity the harness has reported, and once the account
// gives back 5% from that peak it stops opening new positions for the rest
// of the window. An open position is still exited by the rules above; the
// guard only refuses fresh risk after the strategy has demonstrably gone
// wrong, which is exactly when a full-cash re-entry would do the most
// damage. On the dev window (0.78% max drawdown) it never comes close to
// tripping; it exists for the live race, where the bars are not known.
//
// Quantity accounting comes from the harness: the position size for a sell is
// read from the account the batch carries, never from a send-time guess.
// Deterministic: no clock, no environment, no randomness. Every decision is
// a pure function of the bars seen so far.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// Bars are 1 minute; returns are log returns in basis points.
const LOOKBACK = 8;
const ENTER_BPS = 50;
const EXIT_BPS = -50;
const TRAIL_BPS = 200;
const TAKE_PROFIT_BPS = 150;
const MAX_HOLD = 1440;
const COOLDOWN = 30;
const DRAWDOWN_GUARD_BPS = 500;

// Generous slippage cap: one-minute moves are far smaller, so a normal fill
// never trips it, while a freak bar cannot fill at an absurd price.
const MAX_SLIPPAGE_BPS = 200;

const BPS = 10000;

const closes: number[] = [];
let inPosition = false;
let entryClose = 0;
let peakClose = 0;
let heldBars = 0;
let lastExit = -1000000;
let peakEquity = 0n;
let entriesBlocked = false;
let nextId = 1;

function clientId(prefix: string): string {
  return `${prefix}${nextId++}`;
}

/** Log return in basis points between closes[i - n] and closes[i]. */
function retBps(i: number, n: number): number {
  const a = closes[i - n];
  const b = closes[i];
  if (a <= 0 || b <= 0) return 0;
  return Math.log(b / a) * BPS;
}

await runBars({
  onBatch(state: BarsState, batch: Batch) {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    closes.push(Number(bar.c));
    const i = closes.length - 1;
    const close = closes[i];
    const orders: OrderInput[] = [];
    const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
    const heldQty = state.positions.get(SYMBOL)?.qty ?? 0n;

    // Equity drawdown guard: track the peak of the harness-reported equity
    // (exact bigint arithmetic, no floats) and latch new entries off once
    // the account gives back DRAWDOWN_GUARD_BPS from that peak. This runs
    // before both branches: the exit branch below ignores the flag, so a
    // position already open is managed exactly as before.
    if (state.equity > peakEquity) peakEquity = state.equity;
    if (
      !entriesBlocked &&
      peakEquity > 0n &&
      state.equity * BigInt(BPS) <= peakEquity * BigInt(BPS - DRAWDOWN_GUARD_BPS)
    ) {
      entriesBlocked = true;
    }

    if (inPosition) {
      heldBars++;
      if (close > peakClose) peakClose = close;
      const rL = i >= LOOKBACK ? retBps(i, LOOKBACK) : 0;
      if (
        heldBars >= MAX_HOLD ||
        close <= peakClose * (1 - TRAIL_BPS / BPS) ||
        rL < EXIT_BPS ||
        close >= entryClose * (1 + TAKE_PROFIT_BPS / BPS)
      ) {
        inPosition = false;
        lastExit = i;
        // A sell that empties the position is exempt from the minimum
        // notional, and the size comes from the account, so it always
        // matches what is actually held.
        if (heldQty > 0n) {
          orders.push({ side: 'sell', symbol: SYMBOL, qty: heldQty, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: clientId('s') });
        }
      }
    } else if (
      !entriesBlocked &&
      i >= LOOKBACK + 2 &&
      i - lastExit >= COOLDOWN &&
      !state.warmingUp
    ) {
      if (retBps(i, LOOKBACK) > ENTER_BPS) {
        // Buy with all the cash on hand: with no position held, the weight
        // cap admits exactly the cash balance.
        const amt = state.cash;
        if (amt >= minNotional) {
          inPosition = true;
          entryClose = close;
          peakClose = close;
          heldBars = 0;
          orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: amt, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: clientId('b') });
        }
      }
    }

    return orders;
  },
});
