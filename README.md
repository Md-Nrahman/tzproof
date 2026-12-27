# tzproof

Run your test suite in other time zones and on other dates, to find the tests and code that only work where and when you wrote them.

```sh
npx tzproof npm test
```

```
Running the tests as they are: npm test
They pass, in 2.1s. Now 10 scenarios:

✓ utc          UTC                              UTC  2.0s
✗ los-angeles  Los Angeles                      America/Los_Angeles  2.0s
    invoice › shows the due date
    output: /tmp/tzproof-x1Yb2c/los-angeles.log
✓ kolkata      Kolkata, a half-hour zone        Asia/Kolkata  2.1s
✓ auckland     Auckland, often on the next day  Pacific/Auckland  2.0s
...
✗ month-end    January 31                       2027-01-31 12:00  2.0s
    calendar › opens the next month
    output: /tmp/tzproof-x1Yb2c/month-end.log

8 passed, 2 failed
Run one again: tzproof --only los-angeles npm test
```

You don't have to change your tests or your configuration.

## What it finds

- **"Works on my machine"**: `new Date('2026-01-05').getDate()` is 5 in Berlin and 4 in Los Angeles.
- **Days that are not 24 hours long**: adding 24 hours is not "tomorrow" when the clocks change.
- **Months that are too short**: on January 31, `date.setMonth(date.getMonth() + 1)` gives March.
- **Tests with an end date**: a token, coupon or certificate in a test that expires next year, and breaks your build on that day.

## Scenarios

First it runs your tests as they are. If they fail, it tries them in UTC, to tell you if your own time zone is the reason. If they pass, it runs them again in each scenario:

| Id | What changes |
| --- | --- |
| `utc`, `los-angeles`, `kolkata`, `auckland` | The time zone |
| `dst-start` | The day the clocks go forward in New York |
| `dst-end` | The day the clocks go back in Berlin |
| `month-end` | January 31 |
| `leap-day` | February 29 |
| `year-end` | December 31, 23:30 |
| `two-years` | Two years from now |

The dates are always the next ones, so they never get old. `npx tzproof --list` shows them.

A scenario that fails is run once more. If it then passes, tzproof says that the test may be flaky.

## Options

Options go before the test command.

```sh
npx tzproof --only leap-day,dst-end npm test
npx tzproof --skip two-years npm test
npx tzproof --tz Asia/Tokyo npm test
npx tzproof --tz Europe/Berlin --at 2027-10-31T02:30 npx vitest run
```

| Option | |
| --- | --- |
| `--only <ids>` | Run only these scenarios |
| `--skip <ids>` | Leave these scenarios out |
| `--tz <zone>`, `--at <date>` | Run one scenario of your own |
| `--jobs <number>` | Scenarios to run at the same time. The default is 1, because many test suites share a port, a database or a folder |
| `--timeout <seconds>` | Stop a scenario that takes longer |

The exit code is 0 if every scenario passed, 1 if one failed, and 2 if the tests could not be checked.

### In GitHub Actions

Your tests run about 11 times, so once a week is often enough:

```yaml
on:
  schedule:
    - cron: '0 6 * * 1'
jobs:
  tzproof:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with: { node-version: 24 }
      - run: npm ci
      - run: npx tzproof npm test
```

## It tells you when a pass means nothing

Some setups would make every scenario pass without testing anything. tzproof marks these as "not tested" instead:

- **The tests set their own time zone**, for example with `TZ=UTC jest`.
- **The clock could not be changed**, because the test script sets `NODE_OPTIONS` itself. Give tzproof the test command directly, for example `npx tzproof node --experimental-vm-modules node_modules/jest/bin/jest.js`.
- **The results came from a cache**, such as the one of Turborepo or Nx.

## How it works

The time zone is set with the `TZ` environment variable. For the date, a small script is loaded into every Node.js process of your test run. It moves `Date`, `Intl.DateTimeFormat` and `Temporal.Now`, and the clock keeps running from there. It also works inside Jest and jsdom, which have a `Date` of their own, and with fake timers.

Tested with Jest, Vitest, Mocha and `node:test`.

## Limits

- Only Node.js 22 or later. Tests that run in a real browser, in Deno or in Bun keep the real date.
- Databases, servers and the times of files also keep the real date. A test that compares those with `Date.now()` can fail in the date scenarios although the code is fine.
- A failure can be in the test and not in your code. Both are worth fixing, but only one of them hurts your users.

## License

MIT
