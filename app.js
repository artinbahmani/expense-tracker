/*
 * app.js - Expense Tracker UI, rendering and events.
 * Pure money math lives in logic.js (window.Logic). This file owns state,
 * localStorage, SVG chart drawing and all DOM wiring.
 */
(function () {
  'use strict';

  var L = window.Logic;
  var SLUG = 'expense-tracker';
  var K = {
    tx: SLUG + ':transactions',
    budgets: SLUG + ':budgets',
    settings: SLUG + ':settings',
    seeded: SLUG + ':seeded'
  };

  /* ---------- Reference data ---------- */
  var CATEGORIES = {
    expense: [
      { id: 'food', name: 'Food & Drink', icon: '🍔' },
      { id: 'groceries', name: 'Groceries', icon: '🛒' },
      { id: 'transport', name: 'Transport', icon: '🚗' },
      { id: 'housing', name: 'Housing', icon: '🏠' },
      { id: 'utilities', name: 'Utilities', icon: '💡' },
      { id: 'health', name: 'Health', icon: '🩺' },
      { id: 'entertainment', name: 'Entertainment', icon: '🎬' },
      { id: 'shopping', name: 'Shopping', icon: '🛍️' },
      { id: 'education', name: 'Education', icon: '📚' },
      { id: 'travel', name: 'Travel', icon: '✈️' },
      { id: 'other', name: 'Other', icon: '📦' }
    ],
    income: [
      { id: 'salary', name: 'Salary', icon: '💼' },
      { id: 'freelance', name: 'Freelance', icon: '🧑‍💻' },
      { id: 'investment', name: 'Investment', icon: '📈' },
      { id: 'gift', name: 'Gift', icon: '🎁' },
      { id: 'refund', name: 'Refund', icon: '↩️' },
      { id: 'other-income', name: 'Other', icon: '💰' }
    ]
  };

  var CURRENCIES = [
    { code: 'USD', symbol: '$' }, { code: 'EUR', symbol: '€' },
    { code: 'GBP', symbol: '£' }, { code: 'AED', symbol: 'د.إ' },
    { code: 'INR', symbol: '₹' }, { code: 'JPY', symbol: '¥' },
    { code: 'CNY', symbol: '元' }, { code: 'CHF', symbol: 'Fr' },
    { code: 'KRW', symbol: '₩' }, { code: 'BRL', symbol: 'R$' }
  ];

  var PALETTE = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181'];
  var OTHER_COLOR = '#7d7c74';

  var CAT_INDEX = {};
  CATEGORIES.expense.concat(CATEGORIES.income).forEach(function (c) { CAT_INDEX[c.id] = c; });
  CAT_INDEX.__other__ = { id: '__other__', name: 'Other categories', icon: '…' };

  function catInfo(id) {
    return CAT_INDEX[id] || { id: id, name: id || 'Unknown', icon: '•' };
  }

  /* ---------- State ---------- */
  var state = {
    transactions: [],
    budgets: {},
    settings: { currency: '$' },
    ui: { month: currentMonth(), formType: 'expense', editingId: null, catFilter: 'all', search: '' }
  };
  var lastDeleted = null;
  var toastTimer = null;

  /* ---------- Storage ---------- */
  function loadJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (e) { return fallback; }
  }
  function saveJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* quota / private mode */ }
  }
  function saveAll() {
    saveJSON(K.tx, state.transactions);
    saveJSON(K.budgets, state.budgets);
    saveJSON(K.settings, state.settings);
  }

  /* ---------- Helpers ---------- */
  function currentMonth() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function fmtMoney(n) {
    var v = L.round2(n);
    var sign = v < 0 ? '-' : '';
    var abs = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    // Wrap the whole thing in a Unicode LTR isolate (U+2066 ... U+2069) so an
    // RTL currency mark (e.g. AED) cannot visually reorder around the number.
    return '\u2066' + sign + state.settings.currency + abs + '\u2069';
  }
  function fmtShort(n) {
    var abs = Math.abs(n);
    if (abs >= 1000000) return (n / 1000000).toFixed(abs >= 10000000 ? 0 : 1) + 'M';
    if (abs >= 1000) return (n / 1000).toFixed(abs >= 10000 ? 0 : 1) + 'k';
    return String(Math.round(n));
  }
  function monthLabel(ym, longYear) {
    var parts = String(ym).split('-');
    var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, 1);
    return d.toLocaleDateString('en-US', longYear ? { month: 'long', year: 'numeric' } : { month: 'short' });
  }
  function dateLabel(iso) {
    var parts = String(iso).split('-');
    var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() {
    return 'tx_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  /* ---------- Sanitising imported / stored data ---------- */
  function sanitizeTxs(arr) {
    if (!Array.isArray(arr)) return [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var t = arr[i];
      if (!t || typeof t !== 'object') continue;
      var amount = L.num(t.amount);
      if (!(amount > 0)) continue;
      var type = t.type === 'income' ? 'income' : 'expense';
      var date = typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(t.date) ? t.date.slice(0, 10) : null;
      if (!date) continue;
      out.push({
        id: t.id != null ? String(t.id) : uid(),
        type: type,
        amount: L.round2(amount),
        category: typeof t.category === 'string' && t.category ? t.category : (type === 'income' ? 'other-income' : 'other'),
        date: date,
        note: typeof t.note === 'string' ? t.note.slice(0, 120) : ''
      });
    }
    return out;
  }
  function sanitizeBudgets(obj) {
    var out = {};
    if (!obj || typeof obj !== 'object') return out;
    Object.keys(obj).forEach(function (k) {
      var v = L.num(obj[k]);
      if (v > 0) out[k] = L.round2(v);
    });
    return out;
  }

  /* ---------- Sample data ---------- */
  function seedData() {
    var months = L.last6Months(currentMonth());
    var txs = [];
    function add(ym, day, type, cat, amount, note) {
      txs.push({ id: uid(), date: ym + '-' + String(day).padStart(2, '0'), type: type, category: cat, amount: amount, note: note });
    }
    months.forEach(function (ym, i) {
      add(ym, 1, 'income', 'salary', 5200, 'Monthly salary');
      if (i % 2 === 0) add(ym, 12, 'income', 'freelance', 600 + i * 60, 'Side project');
      if (i === months.length - 2) add(ym, 15, 'income', 'gift', 300, 'Birthday gift');
      add(ym, 3, 'expense', 'housing', 1500, 'Rent');
      add(ym, 5, 'expense', 'groceries', 320 + (i * 13) % 90, 'Weekly groceries');
      add(ym, 9, 'expense', 'food', 140 + (i * 17) % 70, 'Restaurants and cafes');
      add(ym, 11, 'expense', 'transport', 90 + (i * 7) % 45, 'Fuel and rides');
      add(ym, 14, 'expense', 'utilities', 170 + (i * 5) % 30, 'Electricity and water');
      add(ym, 18, 'expense', 'entertainment', 60 + (i * 11) % 55, 'Movies and games');
      add(ym, 22, 'expense', 'shopping', 120 + (i * 23) % 160, 'Clothes and gadgets');
      if (i % 3 === 0) add(ym, 25, 'expense', 'health', 200, 'Pharmacy and clinic');
      if (i === months.length - 1) add(ym, 20, 'expense', 'travel', 480, 'Weekend trip');
    });
    return {
      transactions: sanitizeTxs(txs),
      budgets: { housing: 1600, groceries: 400, food: 180, transport: 120, entertainment: 100, shopping: 200, utilities: 200 }
    };
  }

  /* ---------- DOM refs ---------- */
  var el = {};
  function grab() {
    ['currencySelect', 'dataMenuBtn', 'dataMenuPanel', 'exportBtn', 'importBtn', 'sampleBtn', 'clearBtn', 'importFile',
      'prevMonth', 'nextMonth', 'monthInput', 'todayBtn', 'monthReadout',
      'tileIncome', 'tileIncomeSub', 'tileExpense', 'tileExpenseSub', 'tileNet', 'tileNetSub', 'netBadge',
      'tileSave', 'tileSaveSub', 'saveBadge',
      'donutWrap', 'donutCenter', 'donutLegend', 'donutHint', 'trendWrap',
      'budgetList', 'budgetHint',
      'txForm', 'formTitle', 'amountInput', 'categorySelect', 'dateInput', 'noteInput', 'curPrefix',
      'submitBtn', 'cancelEdit', 'formError',
      'categoryFilter', 'searchInput', 'txList', 'tooltip', 'toast'
    ].forEach(function (id) { el[id] = document.getElementById(id); });
    el.typeBtns = Array.prototype.slice.call(document.querySelectorAll('.type-btn'));
  }

  /* ================= Rendering ================= */

  function selectedTxs() { return L.filterMonth(state.transactions, state.ui.month); }

  function renderTiles() {
    var m = selectedTxs();
    var inc = L.sumByType(m, 'income');
    var exp = L.sumByType(m, 'expense');
    var net = L.round2(inc - exp);
    el.tileIncome.textContent = fmtMoney(inc);
    el.tileExpense.textContent = fmtMoney(exp);
    el.tileNet.textContent = fmtMoney(net);
    el.tileIncomeSub.textContent = m.filter(function (t) { return t.type === 'income'; }).length + ' income entries';
    el.tileExpenseSub.textContent = m.filter(function (t) { return t.type === 'expense'; }).length + ' expense entries';

    el.tileNet.classList.toggle('pos', net > 0);
    el.tileNet.classList.toggle('neg', net < 0);
    el.netBadge.textContent = net > 0 ? '▲' : (net < 0 ? '▼' : '=');
    el.netBadge.className = 'badge ' + (net > 0 ? 'up' : (net < 0 ? 'down' : ''));
    el.tileNetSub.textContent = net >= 0 ? 'surplus this month' : 'overspending this month';

    var rate = inc > 0 ? (net / inc) : 0;
    el.tileSave.textContent = inc > 0 ? Math.round(rate * 100) + '%' : 'n/a';
    el.tileSave.classList.toggle('pos', rate > 0);
    el.tileSave.classList.toggle('neg', rate < 0);
    el.saveBadge.textContent = '%';
    el.saveBadge.className = 'badge ' + (rate > 0 ? 'up' : (rate < 0 ? 'down' : ''));
    el.tileSaveSub.textContent = inc > 0 ? 'of income kept' : 'no income logged';
  }

  function renderDonut() {
    var m = selectedTxs();
    var totals = L.categoryTotals(m, 'expense');
    var ranked = L.rankCategories(totals, 6);
    var total = ranked.reduce(function (s, r) { return s + r.amount; }, 0);

    el.donutHint.textContent = ranked.length ? monthLabel(state.ui.month, true) : '';
    el.donutCenter.innerHTML = '<div class="dc-value">' + esc(fmtMoney(total)) +
      '</div><div class="dc-label">' + (total > 0 ? 'total spent' : 'no expenses') + '</div>';

    var size = 176, cx = 88, cy = 88, r = 66, sw = 26;
    var C = 2 * Math.PI * r;
    var svg = '<svg viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="Expense breakdown by category">';
    svg += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#242422" stroke-width="' + sw + '"/>';

    if (total > 0) {
      var acc = 0;
      var gap = ranked.length > 1 ? 0.012 : 0; // fraction of circle used as a gap
      ranked.forEach(function (row, i) {
        var frac = row.amount / total;
        var color = row.isOther ? OTHER_COLOR : PALETTE[i % PALETTE.length];
        var dash = Math.max(frac - gap, 0.0001) * C;
        var offset = -acc * C;
        var pct = Math.round(frac * 100);
        var tip = tipHTML(color, catInfo(row.category).name, fmtMoney(row.amount) + '  ·  ' + pct + '%');
        svg += '<circle class="seg" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" ' +
          'stroke="' + color + '" stroke-width="' + sw + '" stroke-linecap="butt" ' +
          'stroke-dasharray="' + dash.toFixed(2) + ' ' + (C - dash).toFixed(2) + '" ' +
          'stroke-dashoffset="' + offset.toFixed(2) + '" ' +
          'transform="rotate(-90 ' + cx + ' ' + cy + ')" data-tip="' + esc(tip) + '"></circle>';
        acc += frac;
      });
    }
    svg += '</svg>';
    el.donutWrap.innerHTML = svg;

    // Legend
    if (!ranked.length) {
      el.donutLegend.innerHTML = '<li class="empty-legend" style="color:var(--muted)">Add an expense to see the breakdown.</li>';
      el.donutLegend.className = 'legend';
      return;
    }
    el.donutLegend.className = 'legend clickable';
    el.donutLegend.innerHTML = ranked.map(function (row, i) {
      var color = row.isOther ? OTHER_COLOR : PALETTE[i % PALETTE.length];
      var info = catInfo(row.category);
      var pct = Math.round((row.amount / total) * 100);
      // The folded "Other" bucket aggregates several minor categories, so it has
      // no single category to filter by: render it as a non-interactive summary
      // row (no data-cat, no button role). Real rows are click/keyboard filters.
      var attrs = row.isOther
        ? ' class="lg-other"'
        : ' class="lg-hit" data-cat="' + esc(row.category) + '" role="button" tabindex="0"' +
          ' aria-label="Filter transactions by ' + esc(info.name) + '"';
      return '<li' + attrs + '>' +
        '<span class="swatch" style="background:' + color + '"></span>' +
        '<span class="lg-name">' + esc(info.icon + ' ' + info.name) + '</span>' +
        '<span class="lg-amt">' + esc(fmtMoney(row.amount)) + '</span>' +
        '<span class="lg-pct">' + pct + '%</span></li>';
    }).join('');
  }

  function renderTrend() {
    var series = L.trendSeries(state.transactions, state.ui.month);
    var max = 0;
    series.forEach(function (s) { max = Math.max(max, s.income, s.expense); });
    if (max <= 0) max = 1;
    // Round the scale up to a clean-ish top.
    var niceMax = niceCeil(max);

    var W = 480, H = 210, padL = 40, padR = 8, padT = 12, padB = 26;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var groups = series.length;
    var groupW = plotW / groups;
    var barW = Math.min(22, groupW * 0.28);
    var innerGap = 4;

    function y(v) { return padT + plotH - (v / niceMax) * plotH; }

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Income versus expenses over six months">';

    // gridlines + y labels (4 steps)
    var steps = 4;
    for (var g = 0; g <= steps; g++) {
      var val = (niceMax / steps) * g;
      var gy = y(val);
      svg += '<line class="grid-line" x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '"/>';
      svg += '<text class="axis-text" x="' + (padL - 6) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end">' + esc(fmtShort(val)) + '</text>';
    }

    series.forEach(function (s, i) {
      var gx = padL + groupW * i;
      var isSel = s.month === state.ui.month;
      if (isSel) {
        svg += '<rect class="sel-band" x="' + (gx + 2).toFixed(1) + '" y="' + padT + '" width="' + (groupW - 4).toFixed(1) + '" height="' + plotH + '" rx="6"/>';
      }
      var pairW = barW * 2 + innerGap;
      var startX = gx + (groupW - pairW) / 2;
      svg += bar(startX, s.income, y, padT + plotH, barW, '#0ca30c',
        tipHTML('#0ca30c', monthLabel(s.month) + ' income', fmtMoney(s.income)));
      svg += bar(startX + barW + innerGap, s.expense, y, padT + plotH, barW, '#d03b3b',
        tipHTML('#d03b3b', monthLabel(s.month) + ' expenses', fmtMoney(s.expense)));
      svg += '<text class="axis-text month" x="' + (gx + groupW / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(monthLabel(s.month)) + '</text>';
    });

    svg += '</svg>';
    el.trendWrap.innerHTML = svg;
  }

  // Rounded-top bar anchored to the baseline.
  function bar(x, val, y, baseY, w, color, tip) {
    var topY = y(val);
    var h = baseY - topY;
    if (h < 0.6) {
      // near-zero: draw a thin nub so the month is not visually empty
      return '<rect class="bar" x="' + x.toFixed(1) + '" y="' + (baseY - 1.5) + '" width="' + w.toFixed(1) + '" height="1.5" fill="' + color + '" data-tip="' + esc(tip) + '"/>';
    }
    var r = Math.min(4, w / 2, h);
    var x2 = x + w;
    var d = 'M' + x.toFixed(1) + ',' + baseY +
      ' L' + x.toFixed(1) + ',' + (topY + r).toFixed(1) +
      ' Q' + x.toFixed(1) + ',' + topY.toFixed(1) + ' ' + (x + r).toFixed(1) + ',' + topY.toFixed(1) +
      ' L' + (x2 - r).toFixed(1) + ',' + topY.toFixed(1) +
      ' Q' + x2.toFixed(1) + ',' + topY.toFixed(1) + ' ' + x2.toFixed(1) + ',' + (topY + r).toFixed(1) +
      ' L' + x2.toFixed(1) + ',' + baseY + ' Z';
    return '<path class="bar" d="' + d + '" fill="' + color + '" data-tip="' + esc(tip) + '"/>';
  }

  function niceCeil(v) {
    if (v <= 0) return 1;
    var mag = Math.pow(10, Math.floor(Math.log10(v)));
    var norm = v / mag;
    var step;
    if (norm <= 1) step = 1; else if (norm <= 2) step = 2; else if (norm <= 2.5) step = 2.5;
    else if (norm <= 5) step = 5; else step = 10;
    return step * mag;
  }

  function tipHTML(color, title, value) {
    return '<span class="tt-dot" style="background:' + color + '"></span>' +
      esc(title) + '<br><b>' + esc(value) + '</b>';
  }

  function renderBudgets() {
    var m = selectedTxs();
    var spentByCat = L.categoryTotals(m, 'expense');
    var rows = CATEGORIES.expense.map(function (c) {
      var spent = spentByCat[c.id] || 0;
      var budget = state.budgets[c.id] || 0;
      var st = L.budgetStatus(spent, budget);
      return { cat: c, spent: spent, budget: budget, st: st };
    });
    // Meaningful first: budgeted or with spend on top, sorted by fill ratio.
    rows.sort(function (a, b) {
      var aRel = (a.budget > 0 || a.spent > 0) ? 1 : 0;
      var bRel = (b.budget > 0 || b.spent > 0) ? 1 : 0;
      if (aRel !== bRel) return bRel - aRel;
      var ap = a.budget > 0 ? a.st.pct : (a.spent > 0 ? 0.001 : -1);
      var bp = b.budget > 0 ? b.st.pct : (b.spent > 0 ? 0.001 : -1);
      return bp - ap;
    });

    var budgeted = rows.filter(function (r) { return r.budget > 0; });
    var over = budgeted.filter(function (r) { return r.st.level === 'over'; }).length;
    var warn = budgeted.filter(function (r) { return r.st.level === 'warn'; }).length;
    el.budgetHint.textContent = budgeted.length
      ? (budgeted.length + ' set · ' + over + ' over · ' + warn + ' near limit')
      : 'none set yet';

    el.budgetList.innerHTML = rows.map(function (r) {
      var st = r.st;
      var fillPct = st.level === 'none' ? 0 : Math.min(st.pct, 1) * 100;
      var barLevel = st.level === 'none' ? 'ok' : st.level;
      var rowCls = 'budget-row' + (st.level === 'over' ? ' is-over' : st.level === 'warn' ? ' is-warn' : '');
      var figure = r.budget > 0
        ? '<b>' + esc(fmtMoney(r.spent)) + '</b> / ' + esc(fmtMoney(r.budget)) + ' · ' + Math.round(st.pct * 100) + '%'
        : '<b>' + esc(fmtMoney(r.spent)) + '</b> spent';
      return '<div class="' + rowCls + '">' +
        '<div class="budget-head">' +
          '<span class="budget-icon">' + esc(r.cat.icon) + '</span>' +
          '<span class="budget-name">' + esc(r.cat.name) + '</span>' +
          '<span class="budget-status ' + st.level + '">' + esc(st.label) + '</span>' +
        '</div>' +
        '<div class="budget-input-wrap">' +
          '<span class="pfx">' + esc(state.settings.currency) + '</span>' +
          '<input class="budget-input" type="number" min="0" step="10" inputmode="decimal" ' +
            'data-cat="' + esc(r.cat.id) + '" value="' + (r.budget > 0 ? r.budget : '') + '" ' +
            'placeholder="0" aria-label="Budget for ' + esc(r.cat.name) + '">' +
        '</div>' +
        '<div class="budget-figure" style="grid-column:1 / -1">' + figure + '</div>' +
        '<div class="bar-track"><div class="bar-fill ' + barLevel + '" style="width:' + fillPct.toFixed(1) + '%"></div></div>' +
      '</div>';
    }).join('');
  }

  function renderCategoryOptions() {
    var list = CATEGORIES[state.ui.formType];
    el.categorySelect.innerHTML = list.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.icon + '  ' + c.name) + '</option>';
    }).join('');
  }

  function renderCategoryFilter() {
    var opts = ['<option value="all">All categories</option>'];
    CATEGORIES.expense.forEach(function (c) {
      opts.push('<option value="' + esc(c.id) + '">' + esc(c.icon + '  ' + c.name) + '</option>');
    });
    CATEGORIES.income.forEach(function (c) {
      opts.push('<option value="' + esc(c.id) + '">' + esc(c.icon + '  ' + c.name) + '</option>');
    });
    el.categoryFilter.innerHTML = opts.join('');
    el.categoryFilter.value = state.ui.catFilter;
  }

  function renderList() {
    var rows = selectedTxs();
    if (state.ui.catFilter !== 'all') {
      rows = rows.filter(function (t) { return t.category === state.ui.catFilter; });
    }
    var q = state.ui.search.trim().toLowerCase();
    if (q) {
      rows = rows.filter(function (t) {
        return (t.note && t.note.toLowerCase().indexOf(q) >= 0) ||
          catInfo(t.category).name.toLowerCase().indexOf(q) >= 0;
      });
    }
    rows.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    });

    if (!rows.length) {
      var monthTxs = selectedTxs().length;
      var msg = monthTxs === 0
        ? 'No transactions in ' + monthLabel(state.ui.month, true) + '. Add one on the left to get started.'
        : 'No transactions match this filter.';
      el.txList.innerHTML = '<div class="empty"><div class="em-title">Nothing here yet</div>' + esc(msg) + '</div>';
      return;
    }

    el.txList.innerHTML = rows.map(function (t) {
      var info = catInfo(t.category);
      var sign = t.type === 'income' ? '+' : '-';
      var metaBits = [dateLabel(t.date)];
      if (t.note) metaBits.push(t.note);
      return '<div class="tx-row" data-id="' + esc(t.id) + '">' +
        '<div class="tx-icon">' + esc(info.icon) + '</div>' +
        '<div class="tx-main">' +
          '<div class="tx-cat">' + esc(info.name) + '</div>' +
          '<div class="tx-meta">' + esc(metaBits.join('  ·  ')) + '</div>' +
        '</div>' +
        '<div class="tx-amt ' + t.type + '">' + sign + esc(fmtMoney(t.amount)) + '</div>' +
        '<div class="tx-actions">' +
          '<button class="icon-btn edit" data-act="edit" aria-label="Edit transaction">✎</button>' +
          '<button class="icon-btn del" data-act="del" aria-label="Delete transaction">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderCurrencyBits() {
    el.curPrefix.textContent = state.settings.currency;
  }

  function renderAll() {
    renderTiles();
    renderDonut();
    renderTrend();
    renderBudgets();
    renderList();
    renderCurrencyBits();
    el.monthReadout.textContent = 'Showing ' + monthLabel(state.ui.month, true);
    el.monthInput.value = state.ui.month;
  }

  /* ================= Events ================= */

  function setMonth(ym) {
    if (!/^\d{4}-\d{2}$/.test(ym)) return;
    state.ui.month = ym;
    renderAll();
  }

  function setFormType(type) {
    state.ui.formType = type === 'income' ? 'income' : 'expense';
    el.typeBtns.forEach(function (b) { b.classList.toggle('active', b.dataset.type === state.ui.formType); });
    renderCategoryOptions();
  }

  function resetForm() {
    state.ui.editingId = null;
    el.txForm.reset();
    el.dateInput.value = todayISO();
    setFormType('expense');
    el.formTitle.textContent = 'Add transaction';
    el.submitBtn.textContent = 'Add transaction';
    el.cancelEdit.hidden = true;
    el.formError.hidden = true;
  }

  function startEdit(id) {
    var t = state.transactions.find(function (x) { return x.id === id; });
    if (!t) return;
    state.ui.editingId = id;
    setFormType(t.type);
    el.amountInput.value = t.amount;
    el.categorySelect.value = t.category;
    if (el.categorySelect.value !== t.category) {
      // category belongs to the other type or is unknown: add a temporary option
      var info = catInfo(t.category);
      var opt = document.createElement('option');
      opt.value = t.category; opt.textContent = info.icon + '  ' + info.name;
      el.categorySelect.appendChild(opt);
      el.categorySelect.value = t.category;
    }
    el.dateInput.value = t.date;
    el.noteInput.value = t.note || '';
    el.formTitle.textContent = 'Edit transaction';
    el.submitBtn.textContent = 'Save changes';
    el.cancelEdit.hidden = false;
    el.formError.hidden = true;
    el.txForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.amountInput.focus();
  }

  function submitForm(e) {
    e.preventDefault();
    var amount = L.num(el.amountInput.value);
    if (!(amount > 0)) { showError('Enter an amount greater than zero.'); return; }
    var date = el.dateInput.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { showError('Pick a valid date.'); return; }
    var cat = el.categorySelect.value;
    if (!cat) { showError('Choose a category.'); return; }

    var record = {
      type: state.ui.formType,
      amount: L.round2(amount),
      category: cat,
      date: date,
      note: (el.noteInput.value || '').trim().slice(0, 80)
    };

    if (state.ui.editingId) {
      var idx = state.transactions.findIndex(function (x) { return x.id === state.ui.editingId; });
      if (idx >= 0) state.transactions[idx] = Object.assign({}, state.transactions[idx], record);
      showToast('Transaction updated');
    } else {
      record.id = uid();
      state.transactions.push(record);
      showToast('Transaction added');
    }
    saveAll();
    state.ui.month = L.monthKey(date); // jump to the month we just edited
    resetForm();
    renderAll();
  }

  function showError(msg) {
    el.formError.textContent = msg;
    el.formError.hidden = false;
  }

  function deleteTx(id) {
    var idx = state.transactions.findIndex(function (x) { return x.id === id; });
    if (idx < 0) return;
    lastDeleted = { tx: state.transactions[idx], index: idx };
    state.transactions.splice(idx, 1);
    if (state.ui.editingId === id) resetForm();
    saveAll();
    renderAll();
    showToast('Transaction deleted', 'Undo', function () {
      if (!lastDeleted) return;
      state.transactions.splice(Math.min(lastDeleted.index, state.transactions.length), 0, lastDeleted.tx);
      lastDeleted = null;
      saveAll();
      renderAll();
      showToast('Restored');
    });
  }

  function setBudget(catId, value) {
    var v = L.num(value);
    if (v > 0) state.budgets[catId] = L.round2(v);
    else delete state.budgets[catId];
    saveJSON(K.budgets, state.budgets);
    renderBudgets();
  }

  /* ---------- Toast ---------- */
  function showToast(msg, actionLabel, actionFn) {
    clearTimeout(toastTimer);
    var html = '<span>' + esc(msg) + '</span>';
    el.toast.innerHTML = html;
    if (actionLabel && actionFn) {
      var btn = document.createElement('button');
      btn.textContent = actionLabel;
      btn.addEventListener('click', function () { el.toast.hidden = true; actionFn(); });
      el.toast.appendChild(btn);
    }
    el.toast.hidden = false;
    toastTimer = setTimeout(function () { el.toast.hidden = true; }, actionLabel ? 6000 : 2600);
  }

  /* ---------- Tooltip (delegated over charts) ---------- */
  function bindTooltip(container) {
    container.addEventListener('mousemove', function (ev) {
      var tgt = ev.target.closest('[data-tip]');
      if (!tgt) { el.tooltip.hidden = true; return; }
      el.tooltip.innerHTML = tgt.getAttribute('data-tip');
      el.tooltip.hidden = false;
      var pad = 14;
      var tw = el.tooltip.offsetWidth, th = el.tooltip.offsetHeight;
      var x = ev.clientX + pad, yy = ev.clientY + pad;
      if (x + tw > window.innerWidth - 8) x = ev.clientX - tw - pad;
      if (yy + th > window.innerHeight - 8) yy = ev.clientY - th - pad;
      el.tooltip.style.left = Math.max(6, x) + 'px';
      el.tooltip.style.top = Math.max(6, yy) + 'px';
    });
    container.addEventListener('mouseleave', function () { el.tooltip.hidden = true; });
  }

  /* ---------- Export / Import ---------- */
  function exportData() {
    var payload = {
      app: SLUG, version: 1, exportedAt: new Date().toISOString(),
      transactions: state.transactions, budgets: state.budgets, settings: state.settings
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = SLUG + '-backup-' + todayISO() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('Backup downloaded');
  }

  function importData(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result);
        var txs = sanitizeTxs(data.transactions);
        if (!txs.length && (!data.transactions || !data.transactions.length)) {
          showToast('No transactions found in that file');
        }
        if (!window.confirm('Import ' + txs.length + ' transactions? This replaces your current data.')) return;
        state.transactions = txs;
        state.budgets = sanitizeBudgets(data.budgets);
        if (data.settings && typeof data.settings.currency === 'string') {
          state.settings.currency = data.settings.currency;
          el.currencySelect.value = state.settings.currency;
        }
        saveAll();
        saveJSON(K.seeded, true);
        resetForm();
        renderAll();
        showToast('Imported ' + txs.length + ' transactions');
      } catch (err) {
        showToast('Could not read that file. Is it a valid backup?');
      }
    };
    reader.onerror = function () { showToast('Could not read that file.'); };
    reader.readAsText(file);
  }

  function clearData() {
    if (!window.confirm('Delete ALL transactions and budgets? This cannot be undone.')) return;
    state.transactions = [];
    state.budgets = {};
    saveAll();
    saveJSON(K.seeded, true);
    resetForm();
    renderAll();
    showToast('All data cleared');
  }

  function loadSample() {
    if (state.transactions.length && !window.confirm('Replace current data with the sample set?')) return;
    var s = seedData();
    state.transactions = s.transactions;
    state.budgets = s.budgets;
    saveAll();
    saveJSON(K.seeded, true);
    state.ui.month = currentMonth();
    resetForm();
    renderAll();
    showToast('Sample data loaded');
  }

  function toggleDataMenu(force) {
    var open = force != null ? force : el.dataMenuPanel.hidden;
    el.dataMenuPanel.hidden = !open;
    el.dataMenuBtn.setAttribute('aria-expanded', String(open));
  }

  /* ================= Init ================= */
  function bindEvents() {
    // Currency
    el.currencySelect.innerHTML = CURRENCIES.map(function (c) {
      return '<option value="' + esc(c.symbol) + '">' + esc(c.code + '  ' + c.symbol) + '</option>';
    }).join('');
    el.currencySelect.value = state.settings.currency;
    if (el.currencySelect.value !== state.settings.currency) el.currencySelect.selectedIndex = 0;
    el.currencySelect.addEventListener('change', function () {
      state.settings.currency = el.currencySelect.value;
      saveJSON(K.settings, state.settings);
      renderAll();
    });

    // Month controls
    el.prevMonth.addEventListener('click', function () { setMonth(L.shiftMonth(state.ui.month, -1)); });
    el.nextMonth.addEventListener('click', function () { setMonth(L.shiftMonth(state.ui.month, 1)); });
    el.monthInput.addEventListener('change', function () { if (el.monthInput.value) setMonth(el.monthInput.value); });
    el.todayBtn.addEventListener('click', function () { setMonth(currentMonth()); });

    // Type toggle
    el.typeBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        setFormType(b.dataset.type);
        el.formError.hidden = true;
      });
    });

    // Form
    el.txForm.addEventListener('submit', submitForm);
    el.cancelEdit.addEventListener('click', resetForm);
    el.amountInput.addEventListener('input', function () { el.formError.hidden = true; });

    // List actions (delegated)
    el.txList.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-act]');
      if (!btn) return;
      var row = ev.target.closest('.tx-row');
      if (!row) return;
      var id = row.dataset.id;
      if (btn.dataset.act === 'edit') startEdit(id);
      else if (btn.dataset.act === 'del') deleteTx(id);
    });

    // Filters
    el.categoryFilter.addEventListener('change', function () { state.ui.catFilter = el.categoryFilter.value; renderList(); });
    el.searchInput.addEventListener('input', function () { state.ui.search = el.searchInput.value; renderList(); });

    // Budget inputs (delegated change)
    el.budgetList.addEventListener('change', function (ev) {
      var inp = ev.target.closest('.budget-input');
      if (!inp) return;
      setBudget(inp.dataset.cat, inp.value);
    });

    // Donut legend -> filter list (mouse + keyboard). The Other summary row has
    // no data-cat, so it is skipped and stays non-interactive.
    function filterByLegend(li) {
      state.ui.catFilter = li.dataset.cat;
      el.categoryFilter.value = state.ui.catFilter;
      renderList();
      el.txList.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    el.donutLegend.addEventListener('click', function (ev) {
      var li = ev.target.closest('li[data-cat]');
      if (li) filterByLegend(li);
    });
    el.donutLegend.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
      var li = ev.target.closest('li[data-cat]');
      if (!li) return;
      ev.preventDefault(); // stop Space from scrolling the page
      filterByLegend(li);
    });

    // Data menu
    el.dataMenuBtn.addEventListener('click', function (ev) { ev.stopPropagation(); toggleDataMenu(); });
    el.dataMenuPanel.addEventListener('click', function (ev) { ev.stopPropagation(); });
    document.addEventListener('click', function () { toggleDataMenu(false); });
    el.exportBtn.addEventListener('click', function () { toggleDataMenu(false); exportData(); });
    el.importBtn.addEventListener('click', function () { toggleDataMenu(false); el.importFile.click(); });
    el.importFile.addEventListener('change', function () {
      if (el.importFile.files && el.importFile.files[0]) importData(el.importFile.files[0]);
      el.importFile.value = '';
    });
    el.sampleBtn.addEventListener('click', function () { toggleDataMenu(false); loadSample(); });
    el.clearBtn.addEventListener('click', function () { toggleDataMenu(false); clearData(); });

    // Tooltips on both charts
    bindTooltip(el.donutWrap);
    bindTooltip(el.trendWrap);

    // Esc closes menu / cancels edit
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        toggleDataMenu(false);
        if (state.ui.editingId) resetForm();
      }
    });
  }

  function init() {
    grab();

    state.settings = Object.assign({ currency: '$' }, loadJSON(K.settings, {}));
    if (typeof state.settings.currency !== 'string') state.settings.currency = '$';

    var rawTx = loadJSON(K.tx, null);
    var seeded = loadJSON(K.seeded, false);
    if (Array.isArray(rawTx)) {
      state.transactions = sanitizeTxs(rawTx);
      state.budgets = sanitizeBudgets(loadJSON(K.budgets, {}));
    } else if (!seeded) {
      var s = seedData();
      state.transactions = s.transactions;
      state.budgets = s.budgets;
      saveJSON(K.seeded, true);
      saveAll();
    } else {
      state.transactions = [];
      state.budgets = sanitizeBudgets(loadJSON(K.budgets, {}));
    }

    renderCategoryOptions();
    renderCategoryFilter();
    bindEvents();
    resetForm();
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose a tiny surface for debugging / potential headless checks.
  window.__ExpenseApp = { state: state, seedData: seedData, sanitizeTxs: sanitizeTxs };
})();
