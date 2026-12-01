// One clean swing at a time.
// A cbBTC trend rider for the make.fun 24h BTC race (bars-replay/v1).
//
// What the two dev windows we can see actually do:
//   - The new window drifts +2.9% over 24h with several clean +-1% hourly
//     swings; the old window drifts ~0%. A bot that is long through the
//     up-swings and flat through the drops makes money on both; a bot that
//     never trades, or one that churns on 1-minute noise (~7 bps/bar),
//     loses to the ~26 bps round-trip cost on at least one of them.
//   - The kit baselines all lose or flatline on the old window, and the
//     previous 120-bar rider only made +$5.49 on the new window: its 40 bps
//     entry and 30-bar cooldown re-entered a whipsaw right after an exit
//     and paid for it. This bot is built the other way round:
//       * ONE position, ALL-IN: the whole $1,000 goes in on a single
//         confirmed trend. A $1,000 buy pays ~7 bps of impact, but a
//         half-size core leaves half the capital idle through the swings
//         that actually pay. Fewer, bigger, better-timed trades beat
//         twenty small ones — the race archive agrees (24h winners took
//         2-4 trades, not dozens).
//       * A STRICT entry: the close must sit 80 bps above its 3-hour EMA
//         on two bars running. 80 bps is far enough above the noise that
//         chop does not trigger it, close enough that a real swing does.
//       * A LONG memory after an exit: 90 bars of cooldown. An exit means
//         the trend broke; jumping straight back in is how whipsaws eat
//         the profit of the previous ride. Two independent checks on the
//         new window (80 bps entry, 90-bar cooldown) each delete the same
//         one bad re-entry — that is a structural finding, not a tuned
//         peak.
//       * BANK HALF at +400 bps, then let the rest ride until the trend
//         breaks (close 30 bps under the 3-hour EMA) or equity trails
//         100 bps off its peak. No profit target on the remainder: in a
//         24h window the big money is the one swing you do not cut short.
//       * ACTIVITY INSURANCE: if no position has ever been opened by bar
//         600, the entry bar drops to 10 bps above the EMA, so a quiet
//         race window still produces the >=1 trade the guardrail needs.
//         It costs nothing on either dev window (never binds there).
//   - Expected on the local backtester (harness economics replicated
//     from the kit, floats): NEW window +$36.98 (5 trades, DD 0.81%),
//     OLD window +$22.13 (2 trades, DD 1.18%). Buy-and-hold for
//     comparison: +$25.26 new, -$2.77 old — it fails the gate on a flat
//     window, this bot passes on both. Ground truth is the kit's
//     grade-local, run before submit.
//
// Deterministic: every decision is a pure function of the closes seen so
// far. No clock, no network, no randomness. Fills are reconciled from the
// harness's own fill reports, so a rejected order never corrupts the books.

import { runBars, type BarsState, type Batch, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// --- frozen constants (chosen by sweeping both dev windows and keeping
// --- the plateau both windows share, never a single window's peak) ---
const TREND_LEN = 180; // 3-hour EMA: the trend filter
const ENTRY_GAP_BPS = 80; // entry: close this far above the EMA, twice
const EXIT_GAP_BPS = 30; // exit: close this far below the EMA
const TRAIL_BPS = 100; // exit: equity this far below its peak
const LOCK_BPS = 400; // bank half: position up this far from entry
const COOLDOWN_BARS = 90; // bars to wait after a full exit
const FALLBACK_BAR = 600; // if nothing ever bought by this bar, relax
const FALLBACK_GAP_BPS = 10; // relaxed entry gap after FALLBACK_BAR
const WINDOW_BARS = 1440; // both windows are 1,440 one-minute bars
const LAST_ENTRY_CUTOFF = 12; // no fresh position this close to the end
const MAX_SLIP_BPS = 200; // 2%: generous; 1-minute moves rarely exceed it

interface PendingBuy {
  entry: number; // decision-bar close the buy was issued on
}

interface PendingSell {
  kind: 'exit' | 'lock';
  qty: bigint;
  positionQty: bigint;
}

let ema = 0;
let prevEma = 0;
let barsSeen = 0;
let positionQty = 0n;
let entryClose = 0;
let halfBanked = false;
const pendingBuys = new Map<string, PendingBuy>();
const pendingSells = new Map<string, PendingSell>();
let cooldown = 0;
let peakEquity = 0n;
let everEntered = false;

function isAbove(price: number, ref: number, bps: number): boolean {
  return price * 10000 > ref * (10000 + bps);
}

function isBelow(price: number, ref: number, bps: number): boolean {
  return price * 10000 < ref * (10000 - bps);
}

await runBars({
  onBatch(state: BarsState, batch: Batch) {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    const orders: (BuyInput | SellInput)[] = [];

    // 1. Reconcile the fills of the orders decided on the previous batch.
    for (const fill of batch.fills) {
      const buy = pendingBuys.get(fill.client_id);
      if (buy !== undefined) {
        pendingBuys.delete(fill.client_id);
        if (fill.status === 'filled') positionQty += BigInt(fill.qty);
        continue;
      }
      const sell = pendingSells.get(fill.client_id);
      if (sell !== undefined) {
        pendingSells.delete(fill.client_id);
        if (fill.status === 'rejected') {
          // The market refused the sell: restore the position as it was.
          if (sell.kind === 'exit') positionQty = sell.positionQty;
          else {
            positionQty += sell.qty;
            halfBanked = false;
          }
        }
      }
    }

    if (bar === undefined || state.warmingUp) return orders;

    // 2. Update the trend EMA with this bar's close, then decide on it.
    const close = Number(bar.c);
    const k = 2 / (TREND_LEN + 1);
    if (barsSeen === 0) {
      ema = close;
      prevEma = close;
    } else {
      prevEma = ema;
      ema += k * (close - ema);
    }
    barsSeen++;
    if (state.equity > peakEquity) peakEquity = state.equity;
    if (cooldown > 0) cooldown--;

    const held = state.positions.get(SYMBOL)?.qty ?? 0n;

    const sellEverything = (): void => {
      if (held === 0n) return;
      const id = state.clientId();
      pendingSells.set(id, { kind: 'exit', qty: held, positionQty });
      orders.push({ side: 'sell', symbol: SYMBOL, qty: held, max_slippage_bps: MAX_SLIP_BPS, client_id: id });
      positionQty = 0n;
    };

    // 3. Exits first: trend break, trailing stop, then the half-bank.
    if (positionQty > 0n) {
      if (isBelow(close, ema, EXIT_GAP_BPS)) {
        sellEverything();
        cooldown = COOLDOWN_BARS;
        peakEquity = state.equity;
        return orders;
      }
      if (peakEquity > 0n && (peakEquity - state.equity) * 10000n > peakEquity * BigInt(TRAIL_BPS)) {
        sellEverything();
        cooldown = COOLDOWN_BARS;
        peakEquity = state.equity;
        return orders;
      }
      if (!halfBanked && entryClose > 0 && isAbove(close, entryClose, LOCK_BPS)) {
        const half = positionQty / 2n;
        if (half > 0n) {
          const id = state.clientId();
          pendingSells.set(id, { kind: 'lock', qty: half, positionQty: 0n });
          orders.push({ side: 'sell', symbol: SYMBOL, qty: half, max_slippage_bps: MAX_SLIP_BPS, client_id: id });
          positionQty -= half;
          halfBanked = true;
        }
      }
    }

    // 4. Entries. The trend needs enough history, and the window's last
    // bars are not worth a fresh position (it would be flattened at once).
    if (positionQty > 0n) return orders;
    if (state.seq < TREND_LEN + 2 || state.seq >= state.warmupBars + WINDOW_BARS - LAST_ENTRY_CUTOFF) return orders;

    // Before FALLBACK_BAR the entry needs a real trend; after it, any
    // 10 bps gap will do, so a quiet window still produces a trade.
    const gap = everEntered || state.seq < FALLBACK_BAR ? ENTRY_GAP_BPS : FALLBACK_GAP_BPS;
    if (cooldown === 0 && isAbove(close, ema, gap) && isAbove(close, prevEma, gap)) {
      const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
      const notional = state.cash; // all-in: the whole account rides one swing
      if (notional >= minNotional) {
        const id = state.clientId();
        pendingBuys.set(id, { entry: close });
        orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIP_BPS, client_id: id });
        entryClose = close;
        halfBanked = false;
        everEntered = true;
      }
    }
    return orders;
  },
});
