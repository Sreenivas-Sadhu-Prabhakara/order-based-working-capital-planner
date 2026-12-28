# Order cash-gap planner for artisans

Before you say yes to a big order, see whether it will run you out of cash. Enter the material,
wage and other payments the order needs, and the buyer's advance and payment dates. The tool
replays them day by day and shows the **cash gap** (how short you will be, from when, for how many
days), the **advance to ask for** that closes it, and the **breakeven price**. Part of
**Open MSME**, free open-source tools for micro and small businesses in India and the Philippines.

It runs in your browser: a single static page, no build step, no account, no network calls.

## What it does

- **Order and payments**: order date, order price, the cash you can put in, and one line for each
  buyer payment (advance, milestones, balance). The payments must add up to the order price, or
  the plan is refused with the difference.
- **Costs**: one line per purchase or payment, of kind material, wages or other. A line can repeat
  (for example weekly wages: amount per payday, first payday, how many paydays, 7 days between).
- **Cash gap**: a day-by-day table and chart of your cash, the deepest shortfall and its date, the
  days below zero, and:
  - **Advance to ask for**: the smallest extra advance on the order date, taken off the buyer's
    latest payments first, that keeps cash at or above zero every day. It is found by halving the
    range and checked by replaying the whole plan. If even the whole price up front cannot close the
    gap, the tool says so.
  - **Breakeven price**: the sum of all costs. Profit and margin at your price.
  - **Borrowing cost** (optional): simple interest on the end-of-day shortfall at your own rate per
    month (30-day month, not compounded), and profit after interest. This is the least borrowing
    can cost at that rate; a loan of the whole gap for the whole time, full-month charging or fees
    cost more.
  - **Late-payment test** (optional): every buyer payment after the order date moves later by N
    days; the gap, days short, advance and interest are worked again.
- Print or save the plan as a PDF, for example to take to a lender.

Same-day rule: on the order date the advance is counted before spending. On every later date money
out is counted before money in, so a payment arriving later that day cannot hide a shortfall.

## Who it's for

Artisans, weavers, potters, embroiderers and small craft collectives weighing a large order from a
boutique, exporter or retailer, and anyone helping them decide what advance to ask for or how much
working capital to borrow.

## The rules it implements

There is no statutory rate, form or deadline in this tool. Every amount, date and rate is the
user's own input. The only scheme it names is a pointer, not a rule it applies:

| Rule or scheme | How the tool uses it | Source (checked) |
|---|---|---|
| Buyer's advance and milestone terms | Your own agreed dates and amounts, entered as payment lines | Your order or contract |
| Pradhan Mantri MUDRA Yojana (India) | Named only as one place to take the plan; the tool does **not** check eligibility, loan category or limits | [Department of Financial Services, PMMY page](https://financialservices.gov.in/index.php/pradhan-mantri-mudra-yojana-pmmy), checked 29 Dec 2026 |
| Microfinance (Philippines) | Named only; no product, rate or eligibility is built in | none |
| Borrowing interest | Simple interest at the rate you type, % per month, 30-day month | Your lender's quote |

## Install and run

```sh
python3 -m http.server 8137
```

Then open <http://localhost:8137/>. Opening `index.html` directly from disk also works.

Tests (Node 18 or later, no dependencies):

```sh
node --test
```

The core logic is in `assets/wcp.js` (pure functions, money as BigInt paise or centavos). The
screens are in `assets/app.js`. The tests in `test/wcp.test.cjs` cover the worked example, the
same-day rule, the schedule total check, partial advance shifts, plans no advance can fix, the late
test, comma parsing, dates and stored-state checks, plus a brute-force check that the advance found
is the smallest one that works.

## Scope and accuracy

- It plans **one order**. Household spending, other orders and existing loans are outside it,
  except through the cash you say you can put in.
- It assumes the buyer pays in full on the dates you enter and nothing is rejected or cancelled.
  Use the late-payment test to see what a delay does.
- Interest is a simple estimate and a floor: it charges only on each day's end-of-day shortfall. A
  real lender's interest method, fees, and repayment schedule will cost more, and the tool does not
  compound interest or add it to the cash balance.
- Tax on the price or the costs is not modelled: enter the amounts that actually leave and reach
  your hands.
- Amounts are exact to the paisa or centavo. Interest is rounded half away from zero to the
  paisa; percentages to one decimal, half away from zero, except the advance to ask for, which is
  rounded up so that asking for that percentage is never less than the amount. Switching ₹ and ₱ changes the sign only.
- Your plan is kept in this browser's local storage on this device. Anyone who can use this browser
  profile can read it; clearing site data deletes it. Other devices do not see it. Two windows of
  the same browser stay in step; separate devices cannot. If the stored plan is damaged, the tool
  refuses to save over it until you start a new plan.
- It is a planning aid, not a loan application, a contract, or advice that an order is safe.

MIT licensed.
