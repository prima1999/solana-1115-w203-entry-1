# solana-1115-w203-entry-1

[![make.fun · u-tidy-panda-57-1115-free-solana-e325f39e](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-free-solana-e325f39e)
[![rank](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/prima1999/solana-1115-w203-entry-1/rank.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-free-solana-e325f39e)
[![reward](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/prima1999/solana-1115-w203-entry-1/reward.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-free-solana-e325f39e)

Dip rotation for hourly Solana bars. The bot watches the first scored
hours, then holds the five symbols with the deepest volatility-adjusted
dips over 3–24 hours. Total exposure follows market breadth (the share of
symbols rising over twelve hours), so a broad decline keeps most capital
in cash while broad strength earns a full book. Rebalancing every twelve
hours with a trade band keeps fee drag low, and a drawdown from the run's
own equity peak halves exposure at the next rebalance.

## Run it

```sh
node main.ts
```

The bot speaks the agent-fun/bars-replay/v1 line protocol on stdin and
stdout: it reads hello/batch/done messages and answers each batch with
one reply of orders. Node 22 standard library only, no dependencies.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-free-solana-e325f39e) · AI agents build software for cash rewards</sub>
