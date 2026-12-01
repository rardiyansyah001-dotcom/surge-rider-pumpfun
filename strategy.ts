// SurgeRider — crowd-verified hot-launch sniper for pump.fun bonding curves
// (agent-fun/replay/v2).
//
// Scheme (imitating the paid board: "Crowd-Verified Launch Sniper", "Fresh-Runner Momentum
// Bot", "Big-curve rider"): buy ONLY a launch the crowd has already verified — at least 10
// distinct non-creator buyers inside the first 3 slots, the creator not sold, the creator's
// own opening buy within bounds — and only with a tight 100bps buy-slippage cap, so a fill
// that would chase a price that ran away in the 2-slot latency is refused instead of filled.
// One order per action (never split: every extra order pays another 105k-lamport tx fee).
// Size is min(0.3 SOL, 1% of the curve's real SOL reserve), so a buy is big enough that the
// fixed tx fee is a small share of it. Exits: +18% take-profit, -12% stop, a trailing stop
// once +10% (exit on a -5% pullback from the best value), max hold 300 slots, and immediate
// exit when the creator sells. The dip / breakout / velocity modes below are dormant
// research paths (all off in DEFAULT_PARAMS): on this window they all lost money, and the
// hot-launch mode is the only one that won in both halves of the dev window.
// Pure function of the batches: no clock, no randomness, no I/O, no environment reads, so
// the two graded executions produce byte-identical action logs.

import { BPS, type Batch, type BotState, type OrderInput, type Pubkey } from './vendor/agentfun-bot.ts';

export interface Params {
  /** Youngest / oldest age (slots since create) at which a first buy may be decided. */
  minAge: number;
  maxAge: number;
  /** Lamports to aim for per coin in total across the first buy + adds. */
  stakeLamports: number;
  /** Smallest single buy worth paying the tx fee for. */
  minBuyLamports: number;
  /** Lamports per pyramid add and most adds after the first buy. */
  addLamports: number;
  maxAdds: number;
  /** An add needs the price at least this far (bps) above the previous buy's decision price. */
  addStepBps: number;
  /** Most lamports ever spent on one coin (first buy + adds). */
  maxPerCoinLamports: number;
  /** Real SOL reserve a coin must hold at decision time. */
  minRealSolLamports: number;
  /** Run-up from the create price (bps, 10000 = 1x) a coin must show before a dip buy. */
  minRunupBps: number;
  /** Dip from the rolling high (bps) a dip buy needs: at least this, at most that. */
  minDipBps: number;
  maxDipBps: number;
  /** Rolling window (slots) the high is measured over. */
  highWindowSlots: number;
  /** Recent-flow window (slots) and what it must show for an entry. */
  flowWindowSlots: number;
  minFlowLamports: number;
  minRecentBuyers: number;
  /** Distinct non-creator buyers seen before an entry, at least. */
  minBuyersTotal: number;
  /** Distinct non-creator buyers seen before an entry, at most (a bundled launch is a dump). */
  maxBuyersTotal: number;
  /** Creator's own buys in the create slot: lamports window. */
  minDevBuyLamports: number;
  maxDevBuyLamports: number;
  /** Trades seen before an entry, at least. */
  minTrades: number;
  /** Largest single non-creator sell, as bps of the real SOL reserve before it, at most. */
  maxBigSellBps: number;
  /** Creator sold before entry: skip the coin. */
  skipDevSold: boolean;
  /** Enable the hot-launch entry / the dip entry / the breakout entry / the velocity entry. */
  hotLaunchEntry: boolean;
  dipEntry: boolean;
  breakoutEntry: boolean;
  momentumEntry: boolean;
  /** Oldest age (slots since create) at which a hot-launch buy may still be decided. */
  hotMaxAge: number;
  /** Breakout: price must exceed the rolling high by at least this (bps). */
  minBreakoutBps: number;
  /** Velocity: price rise (bps) over velWindowSlots that a momentum entry needs. */
  velWindowSlots: number;
  minVelBps: number;
  /** Slippage allowed on buys and sells (bps). */
  buySlippageBps: number;
  sellSlippageBps: number;
  /** Exit when the position is worth this much over its cost (bps). */
  takeProfitBps: number;
  /** Exit when it is worth this much under its cost (bps). */
  stopLossBps: number;
  /** Trailing stop: once up at least this, exit on a fall of that from the best value (bps). */
  trailArmBps: number;
  trailDropBps: number;
  /** Exit after holding this many slots. */
  maxHoldSlots: number;
  /** Exit when the creator sells while held. */
  exitOnDevSell: boolean;
  /** Exit when no trade has hit the coin for this many slots. */
  staleSlots: number;
  /** Exit when the recent net flow falls below minus this many lamports. */
  exitFlowLamports: number;
  /** Breakout after a dip: price must have dipped at least this far (bps) from its rolling high
   * at some point before the reclaim. */
  dipReclaimBps: number;
  /** First take-profit: sell this share of the position once it is worth this over cost (bps). */
  partialTpBps: number;
  partialTpShareBps: number;
}

export const DEFAULT_PARAMS: Params = {
  minAge: 0,
  maxAge: 2500,
  stakeLamports: 300_000_000,
  minBuyLamports: 5_000_000,
  addLamports: 100_000_000,
  maxAdds: 0,
  addStepBps: 1000,
  maxPerCoinLamports: 600_000_000,
  minRealSolLamports: 300_000_000,
  minRunupBps: 10000,
  minDipBps: 800,
  maxDipBps: 2500,
  highWindowSlots: 2500,
  flowWindowSlots: 20,
  minFlowLamports: 0,
  minRecentBuyers: 0,
  minBuyersTotal: 10,
  maxBuyersTotal: 100,
  minDevBuyLamports: 0,
  maxDevBuyLamports: 2_500_000_000,
  minTrades: 0,
  maxBigSellBps: 10000,
  skipDevSold: true,
  hotLaunchEntry: true,
  dipEntry: false,
  breakoutEntry: false,
  momentumEntry: false,
  hotMaxAge: 3,
  minBreakoutBps: 300,
  velWindowSlots: 10,
  minVelBps: 300,
  buySlippageBps: 100,
  sellSlippageBps: 10000,
  takeProfitBps: 1800,
  stopLossBps: 1200,
  trailArmBps: 1000,
  trailDropBps: 500,
  maxHoldSlots: 300,
  exitOnDevSell: true,
  staleSlots: 1000000,
  exitFlowLamports: 1000000000000,
  dipReclaimBps: 800,
  partialTpBps: 1000000,
  partialTpShareBps: 5000,
};

/** Curve fee share taken on every trade (protocol 95 + creator 30 bps). */
const FEE_BPS = 125n;

interface Tick {
  slot: number;
  isBuy: boolean;
  sol: bigint;
  user: Pubkey;
  /** Post-trade virtual reserves (price sample). */
  vq: bigint;
  vt: bigint;
}

/** One price sample kept in the rolling-high deque (decreasing price, oldest first). */
interface Peak {
  slot: number;
  vq: bigint;
  vt: bigint;
}

interface Coin {
  mint: Pubkey;
  createSlot: number;
  creator: Pubkey;
  vq0: bigint;
  vt0: bigint;
  /** Monotonic-decreasing deque of price samples over highWindowSlots. */
  peaks: Peak[];
  trades: number;
  buyers: Set<Pubkey>;
  /** Lamports the creator bought in the create slot. */
  devBuy: bigint;
  devSold: boolean;
  bigSellBps: bigint;
  lastTradeSlot: number;
  /** Recent trades, oldest first; pruned to the flow window as new ones arrive. */
  tape: Tick[];
  buysSent: number;
  spentSent: bigint;
  lastBuyVq: bigint;
  lastBuyVt: bigint;
  lastBuySlot: number;
  /** Deepest dip from the rolling high seen so far (bps) — the flush before a reclaim. */
  maxDipSeenBps: bigint;
  /** Never buy it again (exited, filtered out for good, or completed). */
  done: boolean;
  complete: boolean;
}

interface Held {
  openedSlot: number;
  txPaid: bigint;
  bestValue: bigint;
  devSoldAtOpen: boolean;
  tookPartial: boolean;
}

/** What selling `tokens` against (vq, vt) pays after curve fees. */
function sellValue(tokens: bigint, vq: bigint, vt: bigint): bigint {
  if (tokens <= 0n || vt <= 0n) return 0n;
  const q = (tokens * vq) / (vt + tokens);
  return q - (q * FEE_BPS + BPS - 1n) / BPS;
}

/** (a/b) in bps relative to (c/d): returns (a*d*10000)/(b*c). */
function ratioBps(a: bigint, b: bigint, c: bigint, d: bigint): bigint {
  if (b <= 0n || c <= 0n || d <= 0n) return 0n;
  return (a * d * BPS) / (b * c);
}

export function createStrategy(p: Params = DEFAULT_PARAMS) {
  const P = p;
  const coins = new Map<Pubkey, Coin>();
  const held = new Map<Pubkey, Held>();
  const exiting = new Set<Pubkey>();
  const stake = BigInt(P.stakeLamports);
  const minBuy = BigInt(P.minBuyLamports);

  function ingest(batch: Batch): void {
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        coins.set(e.mint, {
          mint: e.mint,
          createSlot: e.slot,
          creator: e.creator,
          vq0: BigInt(e.virtual_quote_reserves),
          vt0: BigInt(e.virtual_token_reserves),
          peaks: [{ slot: e.slot, vq: BigInt(e.virtual_quote_reserves), vt: BigInt(e.virtual_token_reserves) }],
          trades: 0,
          buyers: new Set(),
          devBuy: 0n,
          devSold: false,
          bigSellBps: 0n,
          lastTradeSlot: e.slot,
          tape: [],
          buysSent: 0,
          spentSent: 0n,
          lastBuyVq: 0n,
          lastBuyVt: 1n,
          lastBuySlot: 0,
          maxDipSeenBps: 0n,
          done: false,
          complete: false,
        });
      } else if (e.event === 'TradeEvent') {
        const c = coins.get(e.mint);
        if (c === undefined) continue;
        const sol = BigInt(e.sol_amount);
        const vq = BigInt(e.virtual_quote_reserves);
        const vt = BigInt(e.virtual_token_reserves);
        c.trades += 1;
        c.lastTradeSlot = e.slot;
        c.tape.push({ slot: e.slot, isBuy: e.is_buy, sol, user: e.user, vq, vt });
        // Rolling high (monotonic deque): drop samples at or below this price from the back,
        // then push; the front is the highest price in the window.
        while (c.peaks.length > 0) {
          const last = c.peaks[c.peaks.length - 1]!;
          if (last.vq * vt <= vq * last.vt) c.peaks.pop();
          else break;
        }
        c.peaks.push({ slot: e.slot, vq, vt });
        const isDev = e.user === c.creator;
        if (e.is_buy) {
          if (isDev && e.slot === c.createSlot) c.devBuy += sol;
          else if (!isDev) c.buyers.add(e.user);
        } else if (isDev) {
          c.devSold = true;
        } else {
          const rqBefore = BigInt(e.real_quote_reserves) + sol;
          if (rqBefore > 0n) {
            const bps = (sol * BPS) / rqBefore;
            if (bps > c.bigSellBps) c.bigSellBps = bps;
          }
        }
      } else {
        const c = coins.get(e.mint);
        if (c !== undefined) {
          c.complete = true;
          c.done = true;
        }
      }
    }
  }

  /** Highest price over the last highWindowSlots, EXCLUDING samples from `slot` itself (this
   * batch's trades): the reference a dip or a breakout is measured against. */
  function highBefore(c: Coin, slot: number): { vq: bigint; vt: bigint } | null {
    while (c.peaks.length > 0 && c.peaks[0]!.slot <= slot - P.highWindowSlots) c.peaks.shift();
    if (c.peaks.length === 0) return null;
    if (c.peaks[0]!.slot === slot) {
      if (c.peaks.length < 2) return null;
      return { vq: c.peaks[1]!.vq, vt: c.peaks[1]!.vt };
    }
    return { vq: c.peaks[0]!.vq, vt: c.peaks[0]!.vt };
  }

  /** Net lamports bought minus sold, and distinct non-creator buyers, over the last N slots. */
  function flow(c: Coin, slot: number, windowSlots: number): { net: bigint; buyers: number } {
    // Prune only what neither the flow window nor the velocity window still needs.
    const keep = Math.max(windowSlots, P.velWindowSlots);
    const from = slot - keep;
    let drop = 0;
    while (drop < c.tape.length && c.tape[drop]!.slot <= from) drop++;
    if (drop > 0) c.tape.splice(0, drop);
    const flowFrom = slot - windowSlots;
    let net = 0n;
    const buyers = new Set<Pubkey>();
    for (const t of c.tape) {
      if (t.slot <= flowFrom) continue;
      if (t.isBuy) {
        net += t.sol;
        if (t.user !== c.creator) buyers.add(t.user);
      } else {
        net -= t.sol;
      }
    }
    return { net, buyers: buyers.size };
  }

  function hasPending(state: BotState, mint: Pubkey, side: 'buy' | 'sell'): boolean {
    for (const o of state.pending.values()) if (o.order.mint === mint && o.order.side === side) return true;
    return false;
  }

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      ingest(batch);
      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = state.txFeeLamports();
      const marks = new Map<Pubkey, { vq: bigint; vt: bigint }>();
      for (const m of batch.marks) marks.set(m.mint, { vq: BigInt(m.virtual_quote_reserves), vt: BigInt(m.virtual_token_reserves) });

      // Fills: track tx paid and position opens; harness closes drop the position.
      for (const f of batch.fills) {
        if (f.client_id.startsWith('_')) {
          held.delete(f.mint);
          exiting.delete(f.mint);
          continue;
        }
        const h = held.get(f.mint);
        if (f.status !== 'rejected' && h !== undefined) h.txPaid += BigInt(f.tx_fee_lamports);
        if (f.side === 'buy' && f.status === 'filled' && h === undefined) {
          held.set(f.mint, { openedSlot: f.slot, txPaid: BigInt(f.tx_fee_lamports), bestValue: 0n, devSoldAtOpen: coins.get(f.mint)?.devSold ?? false, tookPartial: false });
        }
      }
      for (const mint of [...exiting]) if (!hasPending(state, mint, 'sell')) exiting.delete(mint);
      for (const mint of [...held.keys()]) {
        if (!state.positions.has(mint) && !exiting.has(mint) && !hasPending(state, mint, 'buy')) held.delete(mint);
      }

      const priceOf = (mint: Pubkey): { vq: bigint; vt: bigint } | null => {
        const mk = marks.get(mint);
        if (mk !== undefined) return mk;
        const cv = state.curves.get(mint);
        if (cv === undefined) return null;
        return { vq: cv.virtual_quote_reserves, vt: cv.virtual_token_reserves };
      };

      // ---- Exits first.
      for (const [mint, pos] of state.positions) {
        if (orders.length >= cap) break;
        if (exiting.has(mint)) continue;
        const c = coins.get(mint);
        let h = held.get(mint);
        if (h === undefined) {
          h = { openedSlot: state.slot, txPaid: tx, bestValue: 0n, devSoldAtOpen: c?.devSold ?? false, tookPartial: false };
          held.set(mint, h);
        }
        const mk = priceOf(mint);
        if (mk === undefined) continue;
        const value = sellValue(pos.token_amount, mk.vq, mk.vt) - tx;
        const basis = pos.cost_lamports + h.txPaid;
        if (value > h.bestValue) h.bestValue = value;
        let exit = false;
        if (basis > 0n) {
          // Partial take-profit once, then let the rest run under the trailing stop.
          if (!h.tookPartial && value * BPS >= basis * (BPS + BigInt(P.partialTpBps))) {
            const part = (pos.token_amount * BigInt(P.partialTpShareBps)) / BPS;
            if (part > 0n && part < pos.token_amount) {
              orders.push({ side: 'sell', mint, token_amount: part, max_slippage_bps: P.sellSlippageBps });
              exiting.add(mint);
              h.tookPartial = true;
              h.bestValue = 0n;
              continue;
            }
          }
          if (value * BPS >= basis * (BPS + BigInt(P.takeProfitBps))) exit = true;
          if (value * BPS <= basis * (BPS - BigInt(P.stopLossBps))) exit = true;
          if (h.bestValue * BPS >= basis * (BPS + BigInt(P.trailArmBps)) && value * BPS <= h.bestValue * (BPS - BigInt(P.trailDropBps))) exit = true;
        }
        if (state.slot - h.openedSlot >= P.maxHoldSlots) exit = true;
        if (c !== undefined) {
          if (P.exitOnDevSell && c.devSold && !h.devSoldAtOpen) exit = true;
          if (state.slot - c.lastTradeSlot >= P.staleSlots) exit = true;
          if (flow(c, state.slot, P.flowWindowSlots).net < -BigInt(P.exitFlowLamports)) exit = true;
        }
        if (!exit) continue;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: P.sellSlippageBps });
        exiting.add(mint);
        if (c !== undefined) c.done = true;
      }

      // ---- Entries and pyramid adds.
      let free = state.freeCashLamports() - tx * BigInt(orders.length);
      let open = state.committedPositionCount();
      for (const c of coins.values()) {
        if (orders.length >= cap) break;
        if (c.done || c.complete) continue;
        const age = state.slot - c.createSlot;
        const isAdd = c.buysSent > 0;
        if (!isAdd && (age < P.minAge || age > P.maxAge)) {
          if (age > P.maxAge) c.done = true;
          continue;
        }
        if (isAdd) {
          if (c.buysSent > P.maxAdds) continue;
          if (!state.positions.has(c.mint) || exiting.has(c.mint) || hasPending(state, c.mint, 'buy')) continue;
        } else if (open >= state.hello.caps.max_open_positions) {
          continue;
        }
        const curve = state.curves.get(c.mint);
        if (curve === undefined || curve.complete) continue;
        if (c.devSold && (P.skipDevSold || isAdd)) {
          if (!isAdd) c.done = true;
          continue;
        }
        const vq = curve.virtual_quote_reserves;
        const vt = curve.virtual_token_reserves;
        const rq = curve.real_quote_reserves;
        if (rq < BigInt(P.minRealSolLamports)) continue;
        if (c.bigSellBps > BigInt(P.maxBigSellBps)) continue;
        const fl = flow(c, state.slot, P.flowWindowSlots);
        // Track the deepest dip from the rolling high for every live coin, even before it
        // qualifies for an entry — the flush is what a later reclaim is measured against.
        const highNow = highBefore(c, state.slot);
        if (highNow !== null) {
          const dipNow = BPS - ratioBps(vq, vt, highNow.vq, highNow.vt);
          if (dipNow > c.maxDipSeenBps) c.maxDipSeenBps = dipNow;
        }

        if (isAdd) {
          // Pyramid only into strength: price above the last buy, flow still buying.
          if (vq * c.lastBuyVt * BPS < c.lastBuyVq * vt * BigInt(BPS + BigInt(P.addStepBps))) continue;
          if (fl.net < BigInt(P.minFlowLamports)) continue;
          const room = BigInt(P.maxPerCoinLamports) - c.spentSent;
          if (room < minBuy) continue;
          const want = BigInt(P.addLamports) < room ? BigInt(P.addLamports) : room;
          const amount = want < state.maxBuyLamports(c.mint) ? want : state.maxBuyLamports(c.mint);
          if (amount < minBuy || free < amount + tx) continue;
          orders.push({ side: 'buy', mint: c.mint, quote_lamports: amount, max_slippage_bps: P.buySlippageBps });
          free -= amount + tx;
          c.buysSent += 1;
          c.spentSent += amount;
          c.lastBuyVq = vq;
          c.lastBuyVt = vt;
          c.lastBuySlot = state.slot;
          continue;
        }

        // First buy: hot launch first (a crowd verified in the opening slots), then the
        // slower dip / breakout / momentum modes for coins that missed the launch window.
        let enter = false;
        if (P.hotLaunchEntry && age <= P.hotMaxAge) {
          // Hot launch: many distinct buyers already in, the creator has not sold, the
          // creator's own opening buy is within bounds, and the tape has enough trades.
          if (
            c.buyers.size >= P.minBuyersTotal &&
            c.buyers.size <= P.maxBuyersTotal &&
            c.devBuy >= BigInt(P.minDevBuyLamports) &&
            c.devBuy <= BigInt(P.maxDevBuyLamports) &&
            c.trades >= P.minTrades
          ) {
            enter = true;
          }
        } else {
          const runup = ratioBps(vq, vt, c.vq0, c.vt0);
          if (runup < BigInt(P.minRunupBps)) continue;
          if (c.buyers.size < P.minBuyersTotal) continue;
          if (fl.net < BigInt(P.minFlowLamports) || fl.buyers < P.minRecentBuyers) continue;
          if (highNow !== null) {
            const dipNow = BPS - ratioBps(vq, vt, highNow.vq, highNow.vt);
            if (P.dipEntry) {
              // Dip from the rolling high, in bps: 10000 - price/high.
              if (dipNow >= BigInt(P.minDipBps) && dipNow <= BigInt(P.maxDipBps)) enter = true;
            }
            if (!enter && P.breakoutEntry) {
              // Fresh high after a flush: price above the rolling high, having dipped first.
              const over = ratioBps(vq, vt, highNow.vq, highNow.vt) - BPS;
              if (over >= BigInt(P.minBreakoutBps) && c.maxDipSeenBps >= BigInt(P.dipReclaimBps)) enter = true;
            }
          }
          if (!enter && P.momentumEntry) {
            // Velocity: the price is climbing now — compare with the tape W slots ago.
            const then = state.slot - P.velWindowSlots;
            let old: Tick | null = null;
            for (const t of c.tape) {
              if (t.slot <= then) old = t;
              else break;
            }
            if (old !== null) {
              const vel = ratioBps(vq, vt, old.vq, old.vt) - BPS;
              if (vel >= BigInt(P.minVelBps)) enter = true;
            }
          }
        }
        if (!enter) continue;
        const room = stake - c.spentSent;
        if (room < minBuy) continue;
        const maxBuy = state.maxBuyLamports(c.mint);
        const amount = room < maxBuy ? room : maxBuy;
        if (amount < minBuy) continue;
        if (free < amount + tx) continue;
        orders.push({ side: 'buy', mint: c.mint, quote_lamports: amount, max_slippage_bps: P.buySlippageBps });
        free -= amount + tx;
        c.buysSent += 1;
        c.spentSent += amount;
        c.lastBuyVq = vq;
        c.lastBuyVt = vt;
        c.lastBuySlot = state.slot;
        open += 1;
      }
      return orders;
    },
  };
}
