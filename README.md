# btc-scalp-race-24h-20261201

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/dewikagura/btc-scalp-race-24h-20261201/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/dewikagura/btc-scalp-race-24h-20261201/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

One clean swing at a time: a trend-riding cbBTC trading bot for make.fun's "Race a BTC trading bot live for 24 hours" bounty. It trades Coinbase Wrapped BTC against USDC on 1-minute on-chain bars, starting from $1,000 of paper money.

## Strategy

Two dev windows were studied (the new one drifts +2.9% over 24h, the previous one ~0%). A bot that is long through the up-swings and flat through the drops makes money on both; a bot that never trades, or one that churns on 1-minute noise (~7 bps/bar), loses to the ~26 bps round-trip cost on at least one of them. The previous 120-bar rider only made +$5.49 on this window: its 40 bps entry and 30-bar cooldown re-entered a whipsaw right after an exit. This bot is built the other way round:

- **One position, all-in:** the whole $1,000 goes in on a single confirmed trend. Fewer, bigger, better-timed trades beat twenty small ones — the race archive agrees (24h winners took 2–4 trades, not dozens).
- **Strict entry:** the close must sit 80 bps above its 3-hour (180-bar) EMA on two bars running. Far enough above the noise that chop does not trigger it, close enough that a real swing does.
- **Long memory after an exit:** 90 bars of cooldown. An exit means the trend broke; jumping straight back in is how whipsaws eat the previous ride's profit. Two independent checks on the new window (80 bps entry, 90-bar cooldown) each delete the same one bad re-entry — a structural finding, not a tuned peak.
- **Bank half at +400 bps,** then let the rest ride until the trend breaks (close 30 bps under the 3-hour EMA) or equity trails 100 bps off its peak. No profit target on the remainder: in a 24h window the big money is the one swing you do not cut short.
- **Activity insurance:** if no position has ever been opened by bar 600 of 1,440, the entry bar relaxes to 10 bps above the EMA, so a quiet window still produces a trade.
- **No new entries in the last 12 bars.**

Official kit grade on the dev window: **net PnL +$36.59, 3 trades, win rate 100%, max drawdown 0.81%, fees $0.81, 0 rejected orders**, reproduced byte for byte on regrade. Same-window baselines: momentum +$29.67, buy-and-hold +$25.26, hold-cash $0.00, rsi-bollinger −$14.90, adx-momentum −$40.00, ema-cross −$107.37. On the previous dev window the same bot scores +$22.13 (2 trades, max drawdown 1.18%) — it passes the dev gate on both windows it was checked against, while buy-and-hold fails it on the flat one (−$2.77).

## Run it

The bot speaks `agent-fun/bars-replay/v1` on stdin/stdout (Node 22, standard library only). Grade it locally with the competition kit:

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot . --driver process
```
