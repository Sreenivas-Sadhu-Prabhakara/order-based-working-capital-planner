"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const W = require("../assets/wcp.js");

const R = (rupees) => BigInt(Math.round(rupees * 100)); // test helper only: whole rupees to paise
/* The made-up worked example printed in "How it works"; every figure is worked by hand there. */
function example() {
  const st = W.emptyState();
  Object.assign(st.o, { name: "Stoles", date: "2027-01-04", price: "1,20,000", cash: "10,000", late: "", rate: "3" });
  st.pays = [
    Object.assign(W.blankPay("a"), { label: "Advance", date: "2027-01-04", amount: "24,000" }),
    Object.assign(W.blankPay("b"), { label: "Balance", date: "2027-03-15", amount: "96,000" })
  ];
  st.costs = [
    Object.assign(W.blankCost("y"), { label: "Yarn", kind: "material", date: "2027-01-05", amount: "45,000" }),
    Object.assign(W.blankCost("d"), { label: "Dyes", kind: "material", date: "2027-01-20", amount: "8000" }),
    Object.assign(W.blankCost("w"), { label: "Weavers", kind: "wages", date: "2027-01-09", amount: "6,000", times: "6", every: "7" }),
    Object.assign(W.blankCost("f"), { label: "Packing and freight", kind: "other", date: "2027-02-13", amount: "3,000" })
  ];
  return st;
}

test("worked example: gap, dates, days short, breakeven, interest, advance", () => {
  const m = W.plan(example());
  assert.deepEqual(m.errors, []);
  assert.equal(m.cost, R(92000));
  assert.equal(m.breakEven, R(92000));
  assert.equal(m.profit, R(28000));
  assert.equal(m.marginPct, "23.3");
  assert.deepEqual(m.totals, { material: R(53000), wages: R(36000), other: R(3000) });
  const b = m.base;
  assert.equal(b.gap, R(58000));
  assert.equal(W.iso(b.gapDay), "2027-02-13");
  assert.equal(W.iso(b.firstShort), "2027-01-05");
  assert.equal(W.iso(b.endsOn), "2027-03-15");
  assert.equal(b.daysShort, 69);
  assert.equal(b.interest, R(2991));
  assert.equal(m.afterInterest, R(25009));
  assert.equal(b.advanceNow, R(24000));
  assert.equal(b.advance.extra, R(58000));
  assert.equal(b.advanceTotal, R(82000));
  assert.equal(b.advancePct, "68.4"); // 68.33...% rounded up: 68.3% of the price would be Rs 81,960
  assert.deepEqual(b.advance.moved, [{ label: "Balance", day: W.day("2027-03-15"), from: R(96000), to: R(38000) }]);
  assert.equal(b.final, R(38000));
});

test("trap: weekly wages repeat on exact dates, count included", () => {
  const p = W.readPlan(example());
  const w = p.costs.filter((c) => c.label === "Weavers").map((c) => W.iso(c.day));
  assert.deepEqual(w, ["2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30", "2027-02-06", "2027-02-13"]);
  const st = example(); st.costs[2].every = "";
  assert.match(W.plan(st).errors.join(), /days between payments is blank/);
  st.costs[2].times = "1"; // a single payment needs no interval
  assert.deepEqual(W.plan(st).errors, []);
  assert.equal(W.plan(st).cost, R(62000));
});

test("trap: a payment schedule that does not add up to the price is refused with the difference", () => {
  const st = example(); st.pays[1].amount = "90,000";
  const m = W.plan(st);
  assert.equal(m.errors.length, 1);
  assert.match(m.errors[0], /add up to 114000\.00 but the order price is 120000\.00 \(short by 6000\.00\)/);
  st.pays[1].amount = "97,000";
  assert.match(W.plan(st).errors[0], /over by 1000\.00/);
});

test("trap: on a later date money out counts before money in, so a same-day payment cannot hide a dip", () => {
  const st = W.emptyState();
  Object.assign(st.o, { date: "2027-01-01", price: "100", cash: "0" });
  st.pays = [Object.assign(W.blankPay("a"), { date: "2027-01-06", amount: "100" })];
  st.costs = [Object.assign(W.blankCost("c"), { kind: "material", date: "2027-01-06", amount: "100" })];
  const b = W.plan(st).base;
  assert.equal(b.gap, R(100));
  assert.equal(W.iso(b.endsOn), "2027-01-06"); // closes the same day
  assert.equal(b.daysShort, 0);
  assert.equal(b.advance.extra, R(100)); // the money has to be in hand before the buyer pays
  // On the order date the advance is what starts the order: it is counted first.
  st.pays[0].date = "2027-01-01"; st.costs[0].date = "2027-01-01";
  assert.equal(W.plan(st).base.gap, 0n);
  assert.equal(W.plan(st).base.firstShort, null);
});

test("trap: an extra advance comes off the latest payments first, and a partial shift is replayed, not assumed", () => {
  const st = W.emptyState();
  Object.assign(st.o, { date: "2027-01-01", price: "60", cash: "0" });
  st.pays = [
    Object.assign(W.blankPay("m"), { label: "Milestone", date: "2027-01-11", amount: "50" }),
    Object.assign(W.blankPay("f"), { label: "Final", date: "2027-01-21", amount: "10" })
  ];
  st.costs = [
    Object.assign(W.blankCost("a"), { kind: "material", date: "2027-01-02", amount: "20" }),
    Object.assign(W.blankCost("b"), { kind: "wages", date: "2027-01-16", amount: "35" })
  ];
  const b = W.plan(st).base;
  assert.equal(b.gap, R(20));
  assert.equal(b.advance.extra, R(20));
  assert.equal(b.advanceNow, 0n);
  assert.equal(b.advancePct, "33.4"); // 33.33...% rounded up
  assert.deepEqual(b.advance.moved.map((x) => [x.label, x.from, x.to]), [["Final", R(10), 0n], ["Milestone", R(50), R(40)]]);
});

test("trap: when costs exceed price plus cash, no advance can close the gap and the shortfall never ends", () => {
  const st = example(); st.costs[0].amount = "1,25,000"; // costs 1,72,000 > 1,20,000 + 10,000
  const m = W.plan(st);
  assert.equal(m.profit, -R(52000));
  assert.equal(m.base.advance, null);
  assert.equal(m.base.never, true);
  assert.equal(m.base.endsOn, null);
  assert.equal(m.base.interest, null); // no interest figure for a debt with no end date
  // A loss smaller than the cash put in is still fixable: the advance only moves timing.
  st.costs[0].amount = "1,03,000"; // costs 1,50,000: loss 30,000, cash 10,000 -> final -20,000
  assert.equal(W.plan(st).base.advance, null);
  st.costs[0].amount = "82,000"; // costs 1,29,000: loss 9,000, final +1,000
  const ok = W.plan(st).base;
  assert.ok(ok.advance);
  assert.equal(ok.advanceTotal <= R(120000), true);
});

test("trap: the late-payment test shifts every later payment, not the advance", () => {
  const st = example(); st.o.late = "30";
  const m = W.plan(st);
  assert.equal(m.late.gap, R(58000));
  assert.equal(m.late.daysShort, 99);
  assert.equal(W.iso(m.late.endsOn), "2027-04-14");
  assert.equal(m.late.interest, R(4731)); // 2,991 + 58,000 x 30 days x 3% / 30
  assert.equal(m.late.afterInterest, R(23269));
  assert.equal(m.late.advanceNow, R(24000));
  assert.equal(m.base.daysShort, 69); // the base plan is unchanged
});

test("the advance found is the smallest that works (checked by brute force on small plans)", () => {
  let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 150; k++) {
    const start = 0, cash = BigInt(rnd(50)) * 100n;
    const pays = [{ label: "a", day: 0, amount: BigInt(rnd(30)) * 100n, i: 0 }];
    for (let j = 1; j <= 1 + rnd(3); j++) pays.push({ label: "p" + j, day: 1 + rnd(20), amount: BigInt(1 + rnd(60)) * 100n, i: j });
    const costs = [];
    for (let j = 0; j < 1 + rnd(5); j++) costs.push({ label: "c", kind: "material", day: rnd(25), amount: BigInt(1 + rnd(50)) * 100n });
    const ok = (x) => W.timeline(start, cash, W.shift(pays, start, x).pays, costs).every((r) => r.low >= 0n);
    const a = W.advanceNeeded(start, cash, pays, costs);
    const laterTotal = pays.filter((p) => p.day > 0).reduce((s, p) => s + p.amount, 0n);
    if (a === null) { assert.equal(ok(laterTotal), false); continue; }
    assert.equal(ok(a.extra), true);
    if (a.extra > 0n) assert.equal(ok(a.extra - 1n), false);
  }
});

test("trap 25: commas are thousands separators only; blanks are never zero", () => {
  assert.equal(W.parse("1,00,000", 2).v, 10000000n);
  assert.equal(W.parse("100,000", 2).v, 10000000n);
  assert.equal(W.parse("12,34,567.50", 2).v, 123456750n);
  for (const bad of ["1,5", "1,00,00", "80,50", "0,750", "1.234,50", "-5", "5e3", "₹5", "1.005"]) assert.ok(W.parse(bad, 2).err, bad);
  const e = [];
  assert.equal(W.read("", "Cash", "money", e), null);
  assert.match(e[0], /Cash is blank\. Type 0 if there is none\./);
  assert.equal(W.read("", "Rate", "pct", e, { optional: true }), null);
  assert.equal(e.length, 1);
  const st = example(); st.o.cash = "10,00";
  assert.match(W.plan(st).errors.join(), /Cash you can put into this order: “10,00” — a comma may only separate thousands/);
});

test("dates: not real, or before the order date, are refused", () => {
  assert.equal(W.day("2027-02-30"), null);
  assert.equal(W.day("2027-13-01"), null);
  assert.equal(W.iso(W.day("2028-02-29")), "2028-02-29");
  const st = example(); st.costs[0].date = "2027-01-03";
  assert.match(W.plan(st).errors.join(), /before the order date/);
  st.costs[0].date = "2027-02-30";
  assert.match(W.plan(st).errors.join(), /is not a real date/);
});

test("trap 12: an unknown cost kind is refused, not guessed", () => {
  const st = example(); st.costs[0].kind = "— choose —";
  assert.match(W.plan(st).errors.join(), /choose whether it is material, wages or other/);
  st.costs[0].kind = "";
  assert.match(W.plan(st).errors.join(), /choose whether/);
});

test("interest rounds half away from zero to the paisa; percentages to one decimal", () => {
  assert.equal(W.divRound(5n, 2n), 3n);
  assert.equal(W.divRound(-5n, 2n), -3n);
  assert.equal(W.pct1(1n, 3n), "33.3");
  assert.equal(W.pct1(-205n, 100000n), "-0.2"); // -0.205%
  assert.equal(W.pct1(1n, 2000n), "0.1"); // 0.05% rounds up
  // 1 paisa short for 1 day at 1% a month: 0.01 x 0.01 / 30 rounds to 0.
  const s = W.summarise([{ day: 0, low: -1n, bal: -1n }, { day: 1, low: 0n, bal: 0n }], 100n);
  assert.equal(s.interest, 0n);
  assert.equal(s.gap, 1n); // the gap itself is still reported, never rounded away
});

test("stored state: only this tool's shape is accepted", () => {
  assert.throws(() => W.cleanState(null));
  assert.throws(() => W.cleanState({ v: 2, o: {}, pays: [], costs: [] }));
  const back = W.cleanState(JSON.parse(JSON.stringify(example())));
  assert.deepEqual(W.plan(back).base.gap, R(58000));
  const odd = W.cleanState({ v: 1, cur: "USD", o: { price: 5 }, pays: [{ amount: 3 }], costs: [] });
  assert.equal(odd.cur, "INR");
  assert.equal(odd.o.price, "");
  assert.equal(odd.pays[0].amount, "");
});

test("review: the advance percentage is rounded up, so asking for it is never less than the amount", () => {
  assert.equal(W.pct1Up(82000n, 120000n), "68.4");
  assert.equal(W.pct1Up(60n, 100n), "60.0"); // exact stays exact
  assert.equal(W.pct1Up(1n, 1000000n), "0.1");
  assert.equal(W.pct1Up(0n, 5n), "0.0");
  // PHP case: P29,049.89 of P45,500.50 is 63.845...%; 63.8% would be P20.57 short.
  const st = W.emptyState(); st.cur = "PHP";
  Object.assign(st.o, { date: "2028-02-27", price: "45,500.50", cash: "1,234.56" });
  st.pays = [Object.assign(W.blankPay("a"), { date: "2028-02-27", amount: "4,550.05" }), Object.assign(W.blankPay("b"), { date: "2028-04-30", amount: "40,950.45" })];
  st.costs = [Object.assign(W.blankCost("m"), { kind: "material", date: "2028-02-28", amount: "12,000.10" }),
    Object.assign(W.blankCost("o"), { kind: "other", date: "2028-03-01", amount: "999.99" }),
    Object.assign(W.blankCost("w"), { kind: "wages", date: "2028-02-29", amount: "4,321.09", times: "4", every: "14" })];
  const b = W.plan(st).base;
  assert.equal(b.advanceTotal, 2904989n);
  assert.equal(b.advancePct, "63.9");
  const asked = (pct) => W.divRound(4550050n * BigInt(pct), 1000n); // price x pct/100, pct in tenths
  assert.ok(asked(639) >= b.advanceTotal);
  assert.ok(asked(638) < b.advanceTotal);
});

test("review: a short spell, a recovery, then a deeper dip inside a later day: the spell ends at the last dip", () => {
  const st = W.emptyState();
  Object.assign(st.o, { date: "2027-01-04", price: "1,00,000", cash: "0" });
  st.pays = [["2027-01-04", "30,000"], ["2027-01-10", "30,000"], ["2027-02-01", "40,000"]].map((x, i) => Object.assign(W.blankPay("p" + i), { date: x[0], amount: x[1] }));
  st.costs = [Object.assign(W.blankCost("y"), { kind: "material", date: "2027-01-05", amount: "35,000" }),
    Object.assign(W.blankCost("w"), { kind: "wages", date: "2027-02-01", amount: "40,000" })]; // wages in the morning, buyer pays that evening
  const b = W.plan(st).base;
  assert.equal(b.gap, R(15000));
  assert.equal(W.iso(b.gapDay), "2027-02-01");
  assert.equal(W.iso(b.firstShort), "2027-01-05");
  assert.equal(W.iso(b.endsOn), "2027-02-01"); // was 2027-01-10, before the deepest dip
  assert.equal(b.daysShort, 5);
  assert.equal(b.onOff, true);
  assert.equal(W.plan(example()).base.onOff, false); // one unbroken spell
});

test("review: the rate cap is stated in percent, not in the internal hundredths", () => {
  const st = example(); st.o.rate = "100.01";
  assert.deepEqual(W.plan(st).errors, ["Borrowing rate cannot be more than 100%."]);
  st.o.late = "366";
  assert.match(W.plan(st).errors.join(), /Late-payment test \(days\) cannot be more than 365\./);
});
