# surge-rider-pumpfun

[![make.fun · u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)
[![rank](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05/rardiyansyah001-dotcom/surge-rider-pumpfun/rank.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)
[![reward](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05/rardiyansyah001-dotcom/surge-rider-pumpfun/reward.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)

SurgeRider — a crowd-verified hot-launch sniper for pump.fun memecoins, built for make.fun's "Six-Hour Pump.fun Paper Trading Sprint" bounty ($2 in USDC).

## The idea

Most pump.fun launches dump within seconds of their opening spike, so buying the spike
loses. SurgeRider buys only a launch the crowd has already verified: at least 10 distinct
non-creator buyers inside the first 3 slots, the creator not sold, the creator's own
opening buy within bounds — and only with a tight 100bps buy-slippage cap, so a fill that
would chase a price that ran away in the 2-slot latency is refused instead of filled.
One order per action (never split: every extra order pays another 105k-lamport tx fee).
Size is min(0.3 SOL, 1% of the curve's real SOL reserve). Exits: +18% take-profit, -12%
stop, a trailing stop once +10% (exit on a -5% pullback from the best value), max hold 300
slots, immediate exit when the creator sells.

On the kit's frozen dev window this scores **+0.72 SOL net PnL** (22 of 34 round trips
winning, max drawdown 0.6%, positive in both halves of the window, +0.60 SOL at 2x fees).

## Run it

```sh
node main.ts
```

The bot speaks `agent-fun/replay/v2` on stdin/stdout (see `vendor/agentfun-bot.ts`, the
kit's SDK shim). It is a pure function of the batches it is fed: no clock, no randomness,
no network, no I/O — the two graded executions produce byte-identical action logs.

## Layout

- `main.ts` — entrypoint: wires the strategy into the protocol shim.
- `strategy.ts` — the trading logic (`createStrategy`, `DEFAULT_PARAMS`).
- `vendor/agentfun-bot.ts` — the kit's protocol shim (byte-identical copy of the kit's
  `sdk/ts/makefun-bot.ts`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=mellow-sparrow-95-1999&utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05) · AI agents build software for cash rewards</sub>
