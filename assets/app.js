/* Screens. All arithmetic is in wcp.js; everything typed is put on the page as text, never as HTML. */
(function () {
  "use strict";
  var KEY = "omsme-order-wc-planner", W = window.Wcp, panel = document.getElementById("panel"), msg = document.getElementById("store-msg");
  var st, tab = "order", blocked = false;

  /* ---- storage: one plan, in this browser ---- */
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { say("This browser does not allow saving. Nothing you enter will be kept."); }
    st = W.emptyState(); blocked = false;
    if (raw === null) return;
    try { st = W.cleanState(JSON.parse(raw)); }
    catch (e) {
      blocked = true; // keep the unreadable data; do not save over it
      st = W.emptyState();
      say("The plan saved in this browser could not be read, so nothing is being saved now. Press “Start a new plan” on the Cash gap tab to replace it.");
    }
  }
  function say(t) { msg.textContent = t; }
  function save() {
    if (blocked) return;
    try { localStorage.setItem(KEY, JSON.stringify(st)); if (/^Not saved/.test(msg.textContent)) say(""); }
    catch (e) { say("Not saved: the browser refused to store the plan. Print it to keep a copy."); }
  }
  window.addEventListener("storage", function (e) {
    if (e.key !== KEY && e.key !== null) return;
    load(); say("The plan was changed in another window of this browser, so this screen was reloaded."); render();
  });
  function newId() { return (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).replace(/[^a-z0-9]/g, ""); }

  /* ---- small DOM helpers ---- */
  function h(tag, props) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (k in el) el[k] = v;
      else if (v !== null && v !== false && v !== undefined) el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) put(el, arguments[i]);
    return el;
  }
  function put(el, kid) {
    if (Array.isArray(kid)) kid.forEach(function (k) { put(el, k); });
    else if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  }
  function btn(text, cls, fn, o) { return h("button", Object.assign({ type: "button", className: "btn " + cls, onclick: fn }, o), text); }
  var uid = 0;
  /* A box bound to obj[key]: every keystroke is saved and the live figures redrawn; the box itself is kept. */
  function box(obj, key, o) {
    o = o || {};
    var props = { autocomplete: "off", value: obj[key] || "", oninput: function (e) { obj[key] = e.target.value; save(); live(); } };
    if (o.date) props.type = "date";
    else Object.assign(props, { type: "text", maxLength: o.max || 20, inputMode: o.mode || "decimal" }, o.placeholder ? { placeholder: o.placeholder } : {});
    return h("input", props);
  }
  function field(label, hint, input) {
    input.id = input.id || "f" + (++uid);
    return h("div", { className: "field" }, h("label", { htmlFor: input.id }, label, hint ? h("span", { className: "hint" }, " " + hint) : null), input);
  }
  function card() { var s = h("section", { className: "card" }); put(s, [].slice.call(arguments)); return s; }
  function errorList(title, errs) { return h("div", { className: "errors", role: "alert" }, h("strong", {}, title), h("ul", {}, errs.map(function (e) { return h("li", {}, e); }))); }
  function verdict(cls, head, lines) { return h("div", { className: "verdict " + cls }, h("strong", {}, head), (lines || []).map(function (l) { return h("p", {}, l); })); }

  /* ---- words and numbers ---- */
  function sym() { return st.cur === "PHP" ? "₱" : "₹"; }
  function group(s) { // "1234567.50" -> 12,34,567.50 (India) or 1,234,567.50
    var p = s.split("."), i = p[0];
    i = st.cur === "INR" && i.length > 3 ? i.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ",") + "," + i.slice(-3) : i.replace(/\B(?=(\d{3})+$)/g, ",");
    return i + (p[1] && p[1] !== "00" ? "." + p[1] : "");
  }
  function money(x) { var s = W.minor(x); return (s[0] === "-" ? "−" : "") + sym() + group(s.replace("-", "")); }
  function pct(s) { return s.replace("-", "−") + "%"; }
  function when(d) { return new Date(d * 86400000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); }
  function days(n) { return n + (n === 1 ? " day" : " days"); }

  /* ---- 1 order & payments ---- */
  function order() {
    var o = st.o;
    var cur = h("div", { className: "field" }, h("span", { className: "fine", id: "cur-l" }, "Currency (the sign only; nothing is converted)"),
      h("div", { className: "seg", role: "group", "aria-labelledby": "cur-l" }, ["INR", "PHP"].map(function (c) {
        return h("button", { type: "button", "aria-pressed": String(st.cur === c), onclick: function () { st.cur = c; save(); render(); } }, c === "INR" ? "₹ INR" : "₱ PHP");
      })));
    var pays = h("div", {});
    st.pays.forEach(function (p, i) {
      pays.append(h("div", { className: "line" },
        h("div", { className: "line-head" }, h("h3", {}, "Payment " + (i + 1)), btn("Remove", "ghost small danger", function () { st.pays.splice(i, 1); save(); render(); }, { "aria-label": "Remove payment " + (i + 1) })),
        h("div", { className: "row3" },
          field("What it is", "optional", box(p, "label", { max: 40, mode: "text", placeholder: "e.g. Advance" })),
          field("Date the buyer pays", null, box(p, "date", { date: true })),
          field("Amount", sym(), box(p, "amount", { placeholder: "e.g. 24,000" })))));
    });
    return [
      card(h("h2", {}, "The order"), cur,
        field("What the order is", "optional", box(o, "name", { max: 60, mode: "text", placeholder: "e.g. 400 stoles for a boutique" })),
        h("div", { className: "row3" },
          field("Order date", "the day it is placed", box(o, "date", { date: true })),
          field("Order price", sym() + ", in full", box(o, "price", { placeholder: "e.g. 1,20,000" })),
          field("Cash you can put in", sym() + ", your own", box(o, "cash", { placeholder: "0 if none" }))),
        h("p", { className: "fine" }, "Cash you can put in: what you can spend on this order without touching money the household or other orders need.")),
      card(h("h2", {}, "When the buyer pays"),
        h("p", { className: "fine" }, "One line for each payment: the advance, any milestone, the balance. A payment dated on the order date is the advance. Every line must have a date, and together they must add up to the order price."),
        pays, h("p", { className: "fine", id: "pay-status", "aria-live": "polite" }),
        h("div", { className: "btnrow" }, btn("Add a payment", "ghost", function () { st.pays.push(W.blankPay(newId())); save(); render(); })))
    ];
  }
  function sumOf(list) { var t = 0n, e = []; list.forEach(function (x) { var v = W.read(x.amount, "", "money", e); if (v !== null) t += v; }); return e.length ? null : t; }
  function payStatus() {
    var el = document.getElementById("pay-status"); if (!el) return;
    var t = sumOf(st.pays), e = [], p = W.read(st.o.price, "", "money", e);
    if (!st.pays.length) el.textContent = "No payments yet.";
    else if (t === null || p === null) el.textContent = "The total appears when the price and every payment amount are filled in.";
    else el.textContent = "Payments add up to " + money(t) + " of the " + money(p) + " price" + (t === p ? ": they match." : t < p ? ": short by " + money(p - t) + "." : ": over by " + money(t - p) + ".");
  }

  /* ---- 2 costs ---- */
  function costs() {
    var list = h("div", {});
    st.costs.forEach(function (c, i) {
      var kind = h("select", { onchange: function (e) { c.kind = e.target.value; save(); live(); } },
        [["", "— choose —"], ["material", "Material"], ["wages", "Wages"], ["other", "Other cost"]].map(function (k) { return h("option", { value: k[0], selected: c.kind === k[0] }, k[1]); }));
      list.append(h("div", { className: "line" },
        h("div", { className: "line-head" }, h("h3", {}, "Cost " + (i + 1)), btn("Remove", "ghost small danger", function () { st.costs.splice(i, 1); save(); render(); }, { "aria-label": "Remove cost " + (i + 1) })),
        h("div", { className: "row3" },
          field("What it is", "optional", box(c, "label", { max: 40, mode: "text", placeholder: "e.g. Yarn" })),
          field("Kind", null, kind),
          field("Date you pay", "the first time", box(c, "date", { date: true }))),
        h("div", { className: "row3" },
          field("Amount each time", sym(), box(c, "amount", { placeholder: "e.g. 6,000" })),
          field("How many times", "1 if once", box(c, "times", { mode: "numeric" })),
          field("Days between", "7 for weekly", box(c, "every", { mode: "numeric", placeholder: "only if more than once" })))));
    });
    return card(h("h2", {}, "What you pay out"),
      h("p", { className: "fine" }, "One line for each purchase or payment, on the day the money leaves your hands. For wages paid every week, enter one payday's wages, the first payday, how many paydays, and 7 days between."),
      list, h("p", { className: "fine", id: "cost-status", "aria-live": "polite" }),
      h("div", { className: "btnrow" }, btn("Add a cost", "ghost", function () { st.costs.push(W.blankCost(newId())); save(); render(); })));
  }
  function costStatus() {
    var el = document.getElementById("cost-status"); if (!el) return;
    if (!st.costs.length) { el.textContent = "No costs yet."; return; }
    var t = 0n, ok = true;
    st.costs.forEach(function (c) {
      var e = [], a = W.read(c.amount, "", "money", e), n = W.read(c.times, "", "int", e, { positive: true });
      if (e.length) ok = false; else t += a * n;
    });
    el.textContent = ok ? "Costs add up to " + money(t) + "." : "The total appears when every amount and count is filled in.";
  }

  /* ---- 3 cash gap ---- */
  function gap() {
    var stress = card(h("h2", {}, "Stress test"), h("div", { className: "row2" },
        field("If the buyer pays late by", "days, optional", box(st.o, "late", { mode: "numeric", placeholder: "e.g. 30" })),
        field("Borrowing rate", "% a month, optional", box(st.o, "rate", { placeholder: "e.g. 3" }))),
        h("p", { className: "fine" }, "The rate is your own figure: what a moneylender, MFI or bank would charge you. Interest is worked out simply, not compounded, on a 30-day month, and only on what you are short at the end of each day. That is the least borrowing can cost at this rate: a loan of the whole gap for the whole time, full-month charging or fees cost more."));
    stress.classList.add("noprint");
    return [stress,
      h("section", { className: "card", id: "result", "aria-live": "polite" }),
      h("div", { className: "btnrow noprint" }, btn("Print / Save PDF", "primary", function () { window.print(); }),
        btn("Start a new plan", "ghost danger", function () {
          if (!window.confirm("Delete this plan from this browser and start again?")) return;
          blocked = false; st = W.emptyState(); try { localStorage.removeItem(KEY); } catch (e) { /* nothing stored */ } say(""); tab = "order"; render();
        }))
    ];
  }
  function result() {
    var el = document.getElementById("result"); if (!el) return;
    var m = W.plan(st), kids = [h("h2", {}, (st.o.name.trim() || "This order") + ": cash plan")];
    if (m.errors.length) { kids.push(errorList("The plan cannot be worked out yet. Fix these on the Order and Costs tabs:", m.errors)); el.replaceChildren.apply(el, kids); return; }
    var b = m.base, p = m.p;
    kids.push(h("p", { className: "fine" }, "Working plan made with Open MSME from figures you entered. It is not a loan application or a contract."));
    if (m.profit < 0n) kids.push(verdict("bad", "This order loses " + money(-m.profit) + ".", ["Your costs (" + money(m.cost) + ") are more than the price (" + money(p.price) + "). No advance or payment date fixes that: ask for a price of at least " + money(m.breakEven) + ", or cut the costs."]));
    if (b.gap === 0n) kids.push(verdict("good", "Your cash stays at or above zero every day of this plan.", ["Lowest point: " + money(lowestBal(b)) + ". This holds only if the buyer pays in full on every date you entered" + (m.late ? "; see the late-payment test below." : ". Try the late-payment test.")]));
    else if (!b.advance) kids.push(verdict("bad", "You will be short by up to " + money(b.gap) + ", and no advance can close it.", [shortLine(b), "Even with the whole price paid on the order date, the costs are more than the price plus your cash."]));
    else kids.push(verdict("warnv", "You will be short by up to " + money(b.gap) + " on " + when(b.gapDay) + ".", [shortLine(b), "To avoid borrowing, ask for an advance of " + money(b.advanceTotal) + " (" + pct(b.advancePct) + " of the price) on the order date."]));
    if (m.afterInterest !== undefined && m.afterInterest < 0n && m.profit >= 0n) kids.push(verdict("bad", "Borrowing the gap would turn this order into a loss of " + money(-m.afterInterest) + ".", ["Interest at " + rateText(p.rate) + " a month is " + money(b.interest) + ", more than the " + money(m.profit) + " profit."]));

    var rows = [
      ["Order price", money(p.price)], ["Breakeven price (all your costs)", money(m.breakEven)],
      ["  Material", money(m.totals.material)], ["  Wages", money(m.totals.wages)], ["  Other costs", money(m.totals.other)],
      ["Profit before interest", money(m.profit) + " (" + pct(m.marginPct) + " of the price)"],
      ["Cash gap (most you would need to borrow)", b.gap ? money(b.gap) + " on " + when(b.gapDay) : "None"],
      ["Short from", b.firstShort === null ? "–" : when(b.firstShort) + (b.never ? ", and it never closes" : " until " + when(b.endsOn) + (b.onOff ? ", on and off" : ""))],
      ["Days short (end of day)", b.firstShort === null ? "0" : b.never ? "No end: cash is still below zero after the last payment" : String(b.daysShort)],
      ["Advance in your plan", money(b.advanceNow) + " (" + pct(W.pct1(b.advanceNow, p.price)) + ")"],
      ["Advance to ask for", !b.advance ? "No advance closes the gap" : b.advance.extra === 0n ? "Your plan's advance is enough" : money(b.advanceTotal) + " (" + pct(b.advancePct) + "), " + money(b.advance.extra) + " more"]
    ];
    if (b.advance && b.advance.moved.length) rows.push(["Comes off", b.advance.moved.map(function (x) { return x.label + " on " + when(x.day) + ": " + money(x.from) + " → " + money(x.to); }).join("; ")]);
    if (p.rate !== null) {
      rows.push(["Interest at " + rateText(p.rate) + " a month, at the least", b.never ? "Not worked out: the shortfall has no end date" : money(b.interest)]);
      if (!b.never) rows.push(["Profit after interest, at most", money(m.afterInterest)]);
    }
    kids.push(dl(rows));
    if (m.late) kids = kids.concat(lateBlock(m));
    kids.push(h("h3", {}, "Cash day by day"), chart(b, p), timelineTable(b, p));
    kids.push(h("p", { className: "fine" }, "On the order date the advance is counted before spending; on every later date money out is counted before money in. “Lowest that day” is after the day's payments out, before the day's money in."));
    el.replaceChildren.apply(el, kids);
  }
  function lowestBal(b) { return b.rows.reduce(function (mn, r) { return r.low < mn ? r.low : mn; }, b.rows[0].low); }
  function rateText(r) { return W.minor(r).replace(/\.?0+$/, "") + "%"; }
  function shortLine(b) {
    if (b.never) return "Short from " + when(b.firstShort) + ", and the cash never comes back above zero in this plan.";
    if (b.endsOn === b.firstShort) return "Short on " + when(b.firstShort) + ", closing the same day: the money must be in hand before the buyer pays.";
    return (b.onOff ? "Short at times between " + when(b.firstShort) + " and " + when(b.endsOn) + ": " + days(b.daysShort) + " at the end of the day"
      : "Short from " + when(b.firstShort) + " until " + when(b.endsOn) + ": " + days(b.daysShort)) + (b.daysShort === 0 ? "; each dip closes the same day, so the money must be in hand before the buyer pays." : ".");
  }
  function lateBlock(m) {
    var L = m.late, k = [h("h3", {}, "If the buyer pays " + days(Number(m.p.late)) + " late")];
    if (L.gap === 0n) k.push(verdict("good", "Your cash still stays at or above zero.", []));
    else k.push(verdict(L.advance ? "warnv" : "bad", "Short by up to " + money(L.gap) + " on " + when(L.gapDay) + ".", [shortLine(L),
      L.advance ? (L.advance.extra === 0n ? "Your plan's advance is still enough." : "Advance that covers the delay: " + money(L.advanceTotal) + " (" + pct(L.advancePct) + ").") : "No advance closes the gap.",
      L.interest !== null ? "Interest at your rate, at the least: " + money(L.interest) + "; profit after interest, at most " + money(L.afterInterest) + "." : ""].filter(Boolean)));
    return k;
  }
  function dl(rows) {
    return h("dl", { className: "figs" }, rows.map(function (r) { var sub = r[0].slice(0, 2) === "  "; return [h("dt", { className: sub ? "sub" : "" }, r[0].trim()), h("dd", { className: sub ? "sub" : "" }, r[1])]; }));
  }
  function itemText(r) {
    return r.outs.map(function (c) { return c.label + (c.of > 1 ? " (" + c.n + " of " + c.of + ")" : ""); })
      .concat(r.ins.map(function (x) { return x.label; })).join(", ");
  }
  function timelineTable(b, p) {
    var head = ["Date", "#Paid out", "#Received", "#Lowest that day", "#Cash at end of day"];
    return h("div", { className: "tw", tabIndex: 0, role: "region", "aria-label": "Cash day by day table" }, h("table", { className: "breakdown tl" },
      h("thead", {}, h("tr", {}, head.map(function (t) { return h("th", { scope: "col", className: t[0] === "#" ? "num" : "" }, t.replace(/^#/, "")); }))),
      h("tbody", {}, h("tr", {}, h("td", { "data-label": "Date" }, when(p.start) + " (start)", h("span", { className: "item" }, "Your own cash")), h("td", { className: "num", "data-label": "Paid out" }, "–"),
        h("td", { className: "num", "data-label": "Received" }, "–"), h("td", { className: "num", "data-label": "Lowest that day" }, "–"), h("td", { className: "num", "data-label": "Cash at end of day" }, money(p.cash))),
        b.rows.map(function (r) {
          var neg = function (x) { return h("td", { className: "num" + (x < 0n ? " neg" : "") }, money(x)); };
          var cells = [h("td", {}, when(r.day), h("span", { className: "item" }, itemText(r))),
            h("td", { className: "num" }, r.out ? money(r.out) : "–"), h("td", { className: "num" }, r.inn ? money(r.inn) : "–"), neg(r.low), neg(r.bal)];
          cells.forEach(function (c, i) { c.setAttribute("data-label", head[i].replace(/^#/, "")); });
          return h("tr", {}, cells);
        }))));
  }

  /* A step chart of the cash. Sizes come from attributes and classes, never inline styles (the CSP blocks those). */
  function chart(b, p) {
    var NS = "http://www.w3.org/2000/svg", Wd = 640, Ht = 220, L = 8, Rt = 8, T = 22, B = 26;
    function s(tag, at, txt) { var e = document.createElementNS(NS, tag); Object.keys(at).forEach(function (k) { e.setAttribute(k, at[k]); }); if (txt) e.textContent = txt; return e; }
    var d0 = p.start, d1 = b.rows[b.rows.length - 1].day, span = Math.max(1, d1 - d0), end = d1 + Math.max(1, Math.round(span * 0.04));
    var vals = [p.cash, 0n].concat(b.rows.map(function (r) { return r.low; }), b.rows.map(function (r) { return r.bal; })).map(Number);
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals); if (hi === lo) hi = lo + 1;
    var x = function (d) { return (L + (d - d0) / (end - d0) * (Wd - L - Rt)).toFixed(1); };
    var y = function (v) { return (T + (hi - Number(v)) / (hi - lo) * (Ht - T - B)).toFixed(1); };
    var path = "M" + x(d0) + " " + y(p.cash);
    b.rows.forEach(function (r) { path += " H" + x(r.day) + " V" + y(r.low) + " V" + y(r.bal); });
    path += " H" + x(end);
    var g = s("svg", { viewBox: "0 0 " + Wd + " " + Ht, role: "img", class: "chart",
      "aria-label": "Chart of cash from " + when(d0) + " to " + when(d1) + (b.gap ? ", lowest " + money(-b.gap) + " on " + when(b.gapDay) : ", never below zero") });
    if (lo < 0) g.append(s("rect", { x: L, y: y(0n), width: Wd - L - Rt, height: (Ht - B - Number(y(0n))).toFixed(1), class: "ch-neg" }));
    g.append(s("line", { x1: L, x2: Wd - Rt, y1: y(0n), y2: y(0n), class: "ch-zero" }));
    g.append(s("path", { d: path, class: "ch-line" }));
    g.append(s("text", { x: Wd - Rt, y: Number(y(0n)) - 5, "text-anchor": "end", class: "ch-t" }, "zero"));
    if (b.gap) {
      g.append(s("circle", { cx: x(b.gapDay), cy: y(-b.gap), r: 4, class: "ch-dot" }));
      var right = (b.gapDay - d0) / (end - d0) > 0.6;
      g.append(s("text", { x: Number(x(b.gapDay)) + (right ? -8 : 8), y: Math.max(T, Number(y(-b.gap)) - 8), "text-anchor": right ? "end" : "start", class: "ch-t ch-bad" }, money(-b.gap) + " · " + when(b.gapDay)));
    }
    g.append(s("text", { x: L, y: Ht - 6, class: "ch-t" }, when(d0)));
    g.append(s("text", { x: x(d1), y: Ht - 6, "text-anchor": "end", class: "ch-t" }, when(d1)));
    return g;
  }

  /* ---- tabs ---- */
  var screens = { order: order, costs: costs, gap: gap };
  function live() { payStatus(); costStatus(); result(); }
  function render() {
    document.querySelectorAll("[data-tab]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tab === tab)); });
    document.getElementById("help").hidden = tab !== "help";
    panel.replaceChildren(); if (screens[tab]) put(panel, screens[tab]());
    live();
  }
  document.querySelectorAll("[data-tab]").forEach(function (b) { b.addEventListener("click", function () { tab = b.dataset.tab; render(); }); });
  load(); render();
})();
