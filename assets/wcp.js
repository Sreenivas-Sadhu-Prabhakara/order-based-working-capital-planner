/* Order-based working-capital planner. Pure functions, no DOM, no network.
   Money is BigInt minor units (paise or centavos). Dates are ISO yyyy-mm-dd, counted in whole days (UTC). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Wcp = factory();
})(this, function () {
  "use strict";

  /* ---- reading what was typed ----
     A comma is accepted only as a well-formed thousands separator: Indian (1,00,000) or international (100,000).
     Anything else ("1,5", "1,00,00", "80,50", "0,750") is refused with the text that was typed, never guessed at. */
  var INDIAN = /^[1-9]\d?(,\d\d)*,\d{3}$/, INTL = /^[1-9]\d{0,2}(,\d{3})+$/;
  function blank(s) { return String(s === undefined || s === null ? "" : s).trim() === ""; }
  /* -> { v: BigInt scaled by 10^places } or { err } */
  function parse(s, places) {
    s = String(s === undefined || s === null ? "" : s).trim();
    var m = /^([\d,]*)(?:\.(\d*))?$/.exec(s);
    if (!m || (m[1] === "" && !m[2])) return { err: "not a number" };
    var whole = m[1], frac = m[2] || "";
    if (whole.indexOf(",") >= 0) {
      if (!INDIAN.test(whole) && !INTL.test(whole)) return { err: "a comma may only separate thousands, as in 1,000 or 1,00,000; use a dot for decimals" };
      whole = whole.replace(/,/g, "");
    }
    if (whole.replace(/^0+/, "").length > 11) return { err: "too large" };
    if (frac.length > places) return { err: places ? "at most " + places + " decimal places" : "a whole number is needed" };
    return { v: BigInt((whole || "0") + frac.padEnd(places, "0")) };
  }
  var PLACES = { money: 2, int: 0, pct: 2 };
  /* Read one field. Blank is an error unless optional: a blank is never taken as 0. */
  function read(s, label, kind, errs, o) {
    o = o || {};
    if (blank(s)) { if (!o.optional) errs.push(label + " is blank." + (o.positive ? "" : " Type 0 if there is none.")); return null; }
    var r = parse(s, PLACES[kind]);
    if (r.err) { errs.push(label + ": “" + String(s).trim() + "” — " + r.err + "."); return null; }
    if (o.positive && r.v === 0n) { errs.push(label + " must be more than 0."); return null; }
    if (o.max !== undefined && r.v > BigInt(o.max)) { errs.push(label + " cannot be more than " + (kind === "pct" ? minor(BigInt(o.max)).replace(/\.00$/, "") + "%" : o.max) + "."); return null; }
    return r.v; // money: minor units; int: the integer; pct: hundredths of a percent
  }

  /* ---- dates ---- */
  function day(iso) { // days since 1970-01-01, or null if not a real date
    var p = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(iso || "").trim()); if (!p) return null;
    var t = Date.UTC(+p[1], +p[2] - 1, +p[3]), d = new Date(t);
    if (d.getUTCMonth() !== +p[2] - 1 || d.getUTCDate() !== +p[3]) return null; // 2026-02-30 is not a date
    return Math.round(t / 86400000);
  }
  function iso(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }

  /* ---- arithmetic helpers on BigInt ---- */
  function abs(x) { return x < 0n ? -x : x; }
  /* n/d rounded half away from zero to an integer. */
  function divRound(n, d) { if (d < 0n) { n = -n; d = -d; } var r = (2n * abs(n) + d) / (2n * d); return n < 0n ? -r : r; }
  /* 100 × n/d as a percentage, half away from zero, to one decimal: "12.5". */
  function pct1(n, d) {
    var t = divRound(n * 1000n, d), neg = t < 0n, s = abs(t).toString().padStart(2, "0");
    return (neg ? "-" : "") + s.slice(0, -1) + "." + s.slice(-1);
  }
  /* The same for n >= 0, rounded up: an advance percentage rounded down would ask the buyer for too little. */
  function pct1Up(n, d) { var s = ((n * 1000n + d - 1n) / d).toString().padStart(2, "0"); return s.slice(0, -1) + "." + s.slice(-1); }

  /* ---- state ---- */
  var KINDS = ["material", "wages", "other"];
  function emptyState() {
    return { v: 1, cur: "INR", o: { name: "", date: "", price: "", cash: "", late: "", rate: "" }, pays: [], costs: [] };
  }
  function blankPay(id) { return { id: id, label: "", date: "", amount: "" }; }
  function blankCost(id) { return { id: id, label: "", kind: "", date: "", amount: "", times: "1", every: "" }; }
  /* Accept a stored object only if it has the shape this version writes. */
  function cleanState(x) {
    if (!x || typeof x !== "object" || x.v !== 1 || !x.o || !Array.isArray(x.pays) || !Array.isArray(x.costs)) throw new Error("This is not a plan saved by this tool.");
    var e = emptyState(), str = function (s) { return typeof s === "string" ? s : ""; };
    e.cur = x.cur === "PHP" ? "PHP" : "INR";
    Object.keys(e.o).forEach(function (k) { e.o[k] = str(x.o[k]); });
    e.pays = x.pays.map(function (p, i) { var b = blankPay(str(p && p.id) || "p" + i); Object.keys(b).forEach(function (k) { if (k !== "id") b[k] = str(p && p[k]); }); return b; });
    e.costs = x.costs.map(function (c, i) { var b = blankCost(str(c && c.id) || "c" + i); Object.keys(b).forEach(function (k) { if (k !== "id") b[k] = str(c && c[k]); }); return b; });
    return e;
  }

  /* ---- reading the plan ----
     -> { errors } or { errors: [], start, price, cash, late, rate, pays: [{label, day, amount}], costs: [{label, kind, day, amount}] }
     Cost lines that repeat (weekly wages) are expanded here into one dated outflow each. */
  function readPlan(st) {
    var errs = [], o = st.o;
    var start = day(o.date);
    if (blank(o.date)) errs.push("The order date is blank.");
    else if (start === null) errs.push("The order date “" + o.date + "” is not a real date.");
    var price = read(o.price, "Order price", "money", errs, { positive: true });
    var cash = read(o.cash, "Cash you can put into this order", "money", errs);
    var late = read(o.late, "Late-payment test (days)", "int", errs, { optional: true, max: 365 });
    var rate = read(o.rate, "Borrowing rate", "pct", errs, { optional: true, max: 10000 });
    if (!st.pays.length) errs.push("Add at least one buyer payment.");
    if (!st.costs.length) errs.push("Add at least one cost.");
    function dated(s, who) {
      if (blank(s)) { errs.push(who + ": the date is blank."); return null; }
      var d = day(s);
      if (d === null) { errs.push(who + ": “" + s + "” is not a real date."); return null; }
      if (start !== null && d < start) { errs.push(who + ": " + s + " is before the order date. Money already spent belongs in the cash you put in."); return null; }
      return d;
    }
    var pays = st.pays.map(function (p, i) {
      var who = "Payment " + (i + 1) + (blank(p.label) ? "" : " (" + p.label.trim() + ")");
      return { label: blank(p.label) ? "Payment " + (i + 1) : p.label.trim(), day: dated(p.date, who), amount: read(p.amount, who + ": amount", "money", errs, { positive: true }), i: i };
    });
    var costs = [];
    st.costs.forEach(function (c, i) {
      var who = "Cost " + (i + 1) + (blank(c.label) ? "" : " (" + c.label.trim() + ")");
      if (KINDS.indexOf(c.kind) < 0) errs.push(who + ": choose whether it is material, wages or other.");
      var d = dated(c.date, who), amt = read(c.amount, who + ": amount", "money", errs, { positive: true });
      var times = read(c.times, who + ": how many times", "int", errs, { positive: true, max: 520 });
      var every = times !== null && times > 1n ? read(c.every, who + ": days between payments", "int", errs, { positive: true, max: 366 }) : 0n;
      if (d === null || amt === null || times === null || every === null) return;
      for (var k = 0; k < Number(times); k++) costs.push({ label: blank(c.label) ? "Cost " + (i + 1) : c.label.trim(), kind: c.kind, day: d + k * Number(every), amount: amt, n: k + 1, of: Number(times) });
    });
    if (!errs.length) {
      var sched = pays.reduce(function (s, p) { return s + p.amount; }, 0n);
      if (sched !== price) errs.push("The buyer's payments add up to " + minor(sched) + " but the order price is " + minor(price) + " (" + (sched < price ? "short by " + minor(price - sched) : "over by " + minor(sched - price)) + "). Every rupee or peso of the price must have a payment date.");
    }
    if (errs.length) return { errors: errs };
    return { errors: [], start: start, price: price, cash: cash, late: late, rate: rate, pays: pays, costs: costs };
  }
  function minor(x) { var s = abs(x).toString().padStart(3, "0"); return (x < 0n ? "-" : "") + s.slice(0, -2) + "." + s.slice(-2); }

  /* ---- the replay ----
     Rows are dates in order. On the order date the advance is counted first (it is what starts the order);
     on every later date money out is counted before money in, so a payment that comes later that day cannot hide a dip.
     low = the lowest the cash goes that day; bal = cash at the end of the day. */
  function timeline(start, cash, pays, costs) {
    var by = {};
    function at(d) { return by[d] || (by[d] = { day: d, inn: 0n, out: 0n, ins: [], outs: [] }); }
    pays.forEach(function (p) { var r = at(p.day); r.inn += p.amount; r.ins.push(p); });
    costs.forEach(function (c) { var r = at(c.day); r.out += c.amount; r.outs.push(c); });
    var rows = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.day - b.day; });
    var bal = cash;
    rows.forEach(function (r) {
      r.open = bal;
      if (r.day === start) { bal = bal + r.inn - r.out; r.low = bal < r.open ? bal : r.open; } // advance first, then spending
      else { r.low = bal - r.out; bal = r.low + r.inn; }
      r.bal = bal;
    });
    return rows;
  }

  /* What the replay says: the gap, when it starts and ends, how long it lasts, and the interest on it. */
  function summarise(rows, rate) {
    var s = { gap: 0n, gapDay: null, firstShort: null, endsOn: null, never: false, daysShort: 0, area: 0n, interest: null, final: rows.length ? rows[rows.length - 1].bal : 0n };
    var lastNeg = -1, lastLow = -1;
    rows.forEach(function (r, i) {
      if (r.low < 0n) lastLow = i;
      if (r.low < 0n && -r.low > s.gap) { s.gap = -r.low; s.gapDay = r.day; }
      if (r.low < 0n && s.firstShort === null) s.firstShort = r.day;
      if (r.bal < 0n) {
        lastNeg = i;
        if (i + 1 < rows.length) { var n = rows[i + 1].day - r.day; s.daysShort += n; s.area += -r.bal * BigInt(n); }
      }
    });
    if (s.firstShort !== null) {
      if (lastNeg === rows.length - 1) s.never = true;
      // It ends after the last dip, whether that dip is at the end of a day or inside one (pay out, then the buyer pays).
      else s.endsOn = lastLow > lastNeg ? rows[lastLow].day : rows[lastNeg + 1].day;
      if (s.endsOn !== null) s.onOff = s.daysShort < s.endsOn - s.firstShort; // some days in between end at or above zero
    }
    // Simple interest on the end-of-day shortfall: rate % a month, a month counted as 30 days. Not compounded.
    if (rate !== null && !s.never) s.interest = divRound(s.area * rate, 100n * 100n * 30n);
    return s;
  }

  /* Move `extra` of the price to the order date, taking it off the latest payments first. */
  function shift(pays, start, extra) {
    var later = pays.filter(function (p) { return p.day > start; }).sort(function (a, b) { return b.day - a.day || b.i - a.i; });
    var left = extra, moved = [], out = pays.filter(function (p) { return p.day <= start; }).slice();
    later.forEach(function (p) {
      var take = left < p.amount ? left : p.amount; left -= take;
      if (take > 0n) moved.push({ label: p.label, day: p.day, from: p.amount, to: p.amount - take });
      if (p.amount - take > 0n) out.push({ label: p.label, day: p.day, amount: p.amount - take, i: p.i });
    });
    if (extra > 0n) out.push({ label: "Extra advance", day: start, amount: extra, i: -1 });
    return { pays: out, moved: moved };
  }
  function lowest(rows) { return rows.reduce(function (m, r) { return r.low < m ? r.low : m; }, rows.length ? rows[0].low : 0n); }

  /* The smallest extra advance (on the order date, taken off the latest payments) that keeps cash at or above 0 every day.
     Found by halving the range and checked by a full replay; null when even the whole price up front is not enough. */
  function advanceNeeded(start, cash, pays, costs) {
    var laterTotal = pays.filter(function (p) { return p.day > start; }).reduce(function (s, p) { return s + p.amount; }, 0n);
    function ok(x) { return lowest(timeline(start, cash, shift(pays, start, x).pays, costs)) >= 0n; }
    if (ok(0n)) return { extra: 0n, moved: [] };
    if (!ok(laterTotal)) return null;
    var lo = 0n, hi = laterTotal; // ok(hi), !ok(lo)
    while (hi - lo > 1n) { var mid = (lo + hi) / 2n; if (ok(mid)) hi = mid; else lo = mid; }
    return { extra: hi, moved: shift(pays, start, hi).moved };
  }

  function scenario(p, pays) {
    var rows = timeline(p.start, p.cash, pays, p.costs), s = summarise(rows, p.rate);
    var adv = advanceNeeded(p.start, p.cash, pays, p.costs);
    var now = pays.filter(function (x) { return x.day === p.start; }).reduce(function (t, x) { return t + x.amount; }, 0n);
    s.rows = rows; s.advanceNow = now; s.advance = adv;
    if (adv) { s.advanceTotal = now + adv.extra; s.advancePct = pct1Up(s.advanceTotal, p.price); }
    return s;
  }

  /* Everything the result screen shows. */
  function plan(st) {
    var p = readPlan(st);
    if (p.errors.length) return p;
    var totals = { material: 0n, wages: 0n, other: 0n };
    p.costs.forEach(function (c) { totals[c.kind] += c.amount; });
    var cost = totals.material + totals.wages + totals.other;
    var out = { errors: [], p: p, totals: totals, cost: cost, breakEven: cost, profit: p.price - cost, marginPct: pct1(p.price - cost, p.price) };
    out.base = scenario(p, p.pays);
    out.lastCost = p.costs.reduce(function (m, c) { return c.day > m ? c.day : m; }, p.start);
    out.lastPay = p.pays.reduce(function (m, x) { return x.day > m ? x.day : m; }, p.start);
    if (out.base.interest !== null) out.afterInterest = out.profit - out.base.interest;
    if (p.late !== null && p.late > 0n) {
      var L = Number(p.late);
      out.late = scenario(p, p.pays.map(function (x) { return x.day > p.start ? Object.assign({}, x, { day: x.day + L }) : x; }));
      if (out.late.interest !== null) out.late.afterInterest = out.profit - out.late.interest;
    }
    return out;
  }

  return { blank: blank, parse: parse, read: read, day: day, iso: iso, divRound: divRound, pct1: pct1, pct1Up: pct1Up, minor: minor,
    emptyState: emptyState, blankPay: blankPay, blankCost: blankCost, cleanState: cleanState,
    readPlan: readPlan, timeline: timeline, summarise: summarise, shift: shift, advanceNeeded: advanceNeeded, plan: plan };
});
