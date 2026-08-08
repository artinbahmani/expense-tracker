/*
 * logic.js - pure, DOM-free helpers for Expense Tracker.
 * Kept separate so the core money math can be unit-tested in Node.
 * Every function here is deterministic and side-effect free.
 */
(function (root) {
  'use strict';

  function num(v) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : 0;
  }

  function round2(n) {
    // Cents-safe rounding that avoids float drift like 0.1 + 0.2.
    return Math.round((num(n) + Number.EPSILON) * 100) / 100;
  }

  // 'YYYY-MM-DD' or Date-ish string -> 'YYYY-MM'
  function monthKey(dateStr) {
    return typeof dateStr === 'string' ? dateStr.slice(0, 7) : '';
  }

  function inMonth(tx, ym) {
    return tx && monthKey(tx.date) === ym;
  }

  function filterMonth(txs, ym) {
    if (!Array.isArray(txs)) return [];
    return txs.filter(function (t) { return monthKey(t.date) === ym; });
  }

  function sumByType(txs, type) {
    if (!Array.isArray(txs)) return 0;
    var total = 0;
    for (var i = 0; i < txs.length; i++) {
      if (txs[i] && txs[i].type === type) total += num(txs[i].amount);
    }
    return round2(total);
  }

  function net(txs) {
    return round2(sumByType(txs, 'income') - sumByType(txs, 'expense'));
  }

  // income>0 ? (net / income) as a ratio, else 0. Can be negative.
  function savingsRate(txs) {
    var inc = sumByType(txs, 'income');
    if (inc <= 0) return 0;
    return net(txs) / inc;
  }

  // Sum expense/income per category -> { catId: amount }
  function categoryTotals(txs, type) {
    var out = {};
    if (!Array.isArray(txs)) return out;
    for (var i = 0; i < txs.length; i++) {
      var t = txs[i];
      if (!t || t.type !== type) continue;
      var cat = t.category || 'other';
      out[cat] = round2((out[cat] || 0) + num(t.amount));
    }
    return out;
  }

  // Turn a totals map into a ranked list, folding everything past `limit`
  // into a single "Other" bucket (never cycles colors past the palette).
  function rankCategories(totals, limit) {
    var arr = Object.keys(totals).map(function (k) {
      return { category: k, amount: round2(totals[k]) };
    }).filter(function (r) { return r.amount > 0; });
    arr.sort(function (a, b) {
      if (b.amount !== a.amount) return b.amount - a.amount;
      return a.category < b.category ? -1 : 1;
    });
    if (!limit || arr.length <= limit) return arr;
    var head = arr.slice(0, limit - 1);
    var tail = arr.slice(limit - 1);
    var rest = tail.reduce(function (s, r) { return s + r.amount; }, 0);
    head.push({ category: '__other__', amount: round2(rest), isOther: true });
    return head;
  }

  // 'YYYY-MM' shifted by a whole number of months (can be negative).
  function shiftMonth(ym, delta) {
    var parts = String(ym).split('-');
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    if (!isFinite(y) || !isFinite(m)) return ym;
    var idx = y * 12 + (m - 1) + delta;
    var ny = Math.floor(idx / 12);
    var nm = (idx % 12 + 12) % 12 + 1;
    return ny + '-' + String(nm).padStart(2, '0');
  }

  // The 6 months ending at (and including) `ym`, oldest first.
  function last6Months(ym) {
    var out = [];
    for (var i = 5; i >= 0; i--) out.push(shiftMonth(ym, -i));
    return out;
  }

  // Income + expense totals for each of the last 6 months ending at ym.
  function trendSeries(txs, ym) {
    return last6Months(ym).map(function (m) {
      var slice = filterMonth(txs, m);
      return {
        month: m,
        income: sumByType(slice, 'income'),
        expense: sumByType(slice, 'expense')
      };
    });
  }

  // Budget state for a category: ratio spent, severity level, human label.
  function budgetStatus(spent, budget) {
    spent = num(spent);
    budget = num(budget);
    if (budget <= 0) return { pct: 0, level: 'none', label: 'No budget', remaining: 0 };
    var pct = spent / budget;
    var level, label;
    if (pct >= 1) { level = 'over'; label = 'Over budget'; }
    else if (pct >= 0.8) { level = 'warn'; label = 'Near limit'; }
    else { level = 'ok'; label = 'On track'; }
    return { pct: pct, level: level, label: label, remaining: round2(budget - spent) };
  }

  var Logic = {
    num: num,
    round2: round2,
    monthKey: monthKey,
    inMonth: inMonth,
    filterMonth: filterMonth,
    sumByType: sumByType,
    net: net,
    savingsRate: savingsRate,
    categoryTotals: categoryTotals,
    rankCategories: rankCategories,
    shiftMonth: shiftMonth,
    last6Months: last6Months,
    trendSeries: trendSeries,
    budgetStatus: budgetStatus
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Logic;
  if (root) root.Logic = Logic;
})(typeof window !== 'undefined' ? window : null);
