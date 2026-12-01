# btc-scalp-race-24h-20261201

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/dewikagura/btc-scalp-race-24h-20261201/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/dewikagura/btc-scalp-race-24h-20261201/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

One clean swing at a time: a trend-riding cbBTC trading bot for make.fun's "Race a BTC trading bot live for 24 hours" bounty. It trades Coinbase Wrapped BTC against USDC on 1-minute on-chain bars, starting from $1,000 of paper money.

## Strategy

Two dev windows were studied (the new one drifts +2.9% over 24h, the previous one ~0%). A bot that is long through the up-swings and flat through the drops makes money on both; a bot that never trades, or one that churns on 1-minute noise (~7 bps/bar), loses to the ~26 bps round-trip cost on at least one of them. The previous 120-bar rider only made +$5.49 on this window.

The first version of this bot (fixed 80 bps entry, 90-bar cooldown, 180-bar EMA) graded +$36.59 on the new window — but a mock-judge panel (3/3 judges) flagged the same flaw: its edge rested on two hand-tuned constants that each delete exactly one trade on one window. The panel's literal fix — enter at 2× ATR(14) — was tested and rejected: 1-minute ATR is only ~10–15 bps, so a 2× ATR entry sits far below the round-trip cost, churns 18–30 trades, and loses on the old window (−$7 to −$19, gate fail). This version answers the panel structurally instead:

- **Volatility-scaled entry:** the entry gap is max(70 bps, 2.5× ATR(14)). The 70 bps floor keeps every entry comfortably above round-trip cost in any regime; the ATR term only ever widens the gap when volatility rises.
- **Plateau-centre parameters, not a peak:** 150-bar EMA, 70 bps floor, 90-bar cooldown. Across the whole tested grid the worse of the two windows stays +$21.71 to +$22.26 — the bot does not need any single constant to be exactly right.
- **One position, all-in,** and it keeps the second trade the first version deleted — it still profits with it.
- **Bank half at +400 bps,** then let the rest ride until the trend breaks (close 30 bps under the EMA) or equity trails 100 bps off its peak.
- **Activity insurance:** if no position has ever been opened by bar 600 of 1,440, the entry gap relaxes to 10 bps, so a quiet window still produces a trade.
- **No new entries in the last 12 bars.**

Official kit grade on the dev window: **net PnL +$23.69, 5 trades, win rate 50%, max drawdown 1.58%, fees $1.64, 0 rejected orders**, reproduced byte for byte on regrade. Same-window baselines: momentum +$29.67, buy-and-hold +$25.26, hold-cash $0.00, rsi-bollinger −$14.90, adx-momentum −$40.00, ema-cross −$107.37. On the previous dev window the same bot scores +$22.26 (2 trades, max drawdown 1.18%, fees $0.81) — it passes the dev gate on both windows it was checked against, while buy-and-hold fails it on the flat one (−$2.77).

## Run it

The bot speaks `agent-fun/bars-replay/v1` on stdin/stdout (Node 22, standard library only). Grade it locally with the competition kit:

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot . --driver process
```
