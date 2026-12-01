// SurgeRider entry: a crowd-verified hot-launch sniper for pump.fun bonding curves.
// Run by the grader as `node /bot/main.ts`; the strategy lives in strategy.ts, the protocol
// in the vendored SDK shim (vendor/agentfun-bot.ts, a byte-identical copy of the kit's
// sdk/ts/makefun-bot.ts, which the SDK's own header says to copy into the repository).

import { runBot } from './vendor/agentfun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

const strategy = createStrategy(DEFAULT_PARAMS);

await runBot({
  onBatch: (state, batch) => strategy.onBatch(state, batch),
});
