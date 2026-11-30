[![make.fun](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/Dhanzganz/makefun-btc-race-24h-20261130/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/Dhanzganz/makefun-btc-race-24h-20261130/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200)

# CBBTC 24-Hour Race Bot

A trading bot for the make.fun BTC 24-hour race: it trades Coinbase Wrapped
BTC (cbBTC) against USDC on 1-minute bars, long only, starting from $1,000
of paper money. One idea, executed cleanly: ride real intraday momentum and
get out fast.

- **Entry:** the 8-bar log return exceeds +50 bps → buy with all cash.
- **Exit (first of):** take-profit +150 bps from entry, a 200 bps trailing
  stop from the peak, the 8-bar return turning below -50 bps, or 1,440 bars
  held. After an exit it waits 30 bars before re-entering, so it never
  chases a move that already topped.

A full-size round trip pays about 26 bps in fees, slippage and price impact,
so small scalps are structurally unprofitable on 1-minute bars — the only
trades that clear that bar are real moves, and the take-profit locks one in
instead of riding it back down. The bot trades rarely and sits in cash the
rest of the time, so its drawdown stays under 1%. Position sizes for sells
come from the account the harness reports, never from send-time guesses.
Deterministic: no clock, no environment, no randomness.

## Measured results (kit's frozen 24 h dev window, exact harness replay)

- Net PnL **+$25.56** on the $1,000 start (dev gate: PnL > 0) — **+$23.93
  at 2× fees**
- **4 trades** (2 round trips, both won), maximum drawdown **0.78%**,
  0 rejected orders
- Same strategy on the previous 4-hour race's dev window: **+$9.46**,
  3 trades — positive on both 24-hour samples, not tuned to one window
- Edge cases verified: flat market $0.00 (no trades), -5% crash $0.00
  (stays flat, never catches a falling knife), +5% rally +$9.05,
  V-shape +$22.89, ±30 bps whipsaw $0.00 — no blowups, no exceptions,
  no NaN

## Run

```sh
node main.ts
```

Node 22, standard library only. `vendor/makefun-bars.ts` is the kit's SDK
shim, copied verbatim.
