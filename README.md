**Live demo: https://artinbahmani.github.io/expense-tracker/**

# Expense Tracker

A clean, fully local personal expense tracker with charts, budgets and multi-currency support. Everything runs in your browser: no accounts, no server, no network calls. Your data lives in `localStorage` and never leaves your device.

## Features

- **Add / edit / delete transactions** with amount, type (income or expense), category, date and an optional note.
- **Monthly view** driven by one month selector (previous, next, jump to this month). Summary tiles show income, expenses, net balance and savings rate for the selected month.
- **Two charts, drawn as inline SVG** (no libraries):
  - a category donut of the month's expenses (top categories, the rest folded into one bucket, with a full legend and hover tooltips), and
  - a 6-month income-versus-expenses trend as grouped bars.
- **Budgets:** set a monthly limit per category. Progress bars turn amber near the limit and red once over, each with a matching text label so state is never colour alone.
- **Filter the list** by month, by category and by free-text search over notes.
- **Multi-currency symbol** picker (USD, EUR, GBP, AED, INR, JPY and more).
- **Export / import a JSON backup**, load a sample data set, or clear everything.
- **Undo** on delete, keyboard-friendly controls, responsive down to small phones, dark dashboard styling.

## How to use

1. Open the live demo (or `index.html` locally). On first visit it loads a sample data set so the dashboard is alive; use **Data ▸ Clear all data** to start fresh.
2. Pick a month with the arrows or the month field. All tiles, charts and budgets update to that month.
3. Add a transaction with the form on the left: choose Expense or Income, type an amount, pick a category and date, add a note, then **Add transaction**.
4. Set budgets in the Budgets card by typing a limit next to any category.
5. Use **Data ▾** in the header to export a backup, import one, load sample data, or clear everything.

## Controls

- Month arrows `‹` `›` and the month field change the selected month; **This month** jumps back to today.
- `✎` edits a transaction, `✕` deletes it (with an Undo toast).
- Click a donut legend row to filter the list to that category.
- `Esc` closes the data menu and cancels an in-progress edit.

## Run locally

No build step. It is plain static files.

```
git clone https://github.com/artinbahmani/expense-tracker.git
cd expense-tracker
python3 -m http.server 8080
```

Then open `http://localhost:8080`. Or just open `index.html` directly in a browser.

## Notes

Figures are estimates only, for personal budgeting. This is not financial advice.

## License

MIT License. See [LICENSE](LICENSE).
