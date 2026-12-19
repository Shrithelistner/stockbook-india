# StockBook India

Build a polished, modern business web app called StockBook for my B2B
trading business in India (items such as Maala, Plates, Toran, Ghanti, Moti, Ghungroo, Plastic Beads and Glass Beads). Design it as a SaaS-style application, not a
spreadsheet: left sidebar on desktop, bottom tab bar on mobile, stat cards,
detail pages, slide-over forms for adding records, dropdowns and automatic
calculations. No editable grid cells.

Use Supabase for the database and email login. Currency is Indian Rupees with
Indian number formatting (1,25,000). Every list must have search, filters and
sorting, and let me save a filter as a named view.

Create these tables and screens:
- items: name, category, unit (piece, dozen, kg, packet, bunch), selling_price,
  opening_stock, low_stock_alert, is_active
- customers: name, phone, city (dropdown), state (dropdown of Indian states),
  gstin (optional), credit_days, default_salesman, notes
- suppliers: name, phone, city, state, gstin (optional), notes
- salesmen: name, phone, is_active

City and State must always be dropdowns fed from a managed list that I can add
to, never free text. Each item has exactly one unit, and it is sold in the unit
it is bought in. Every record has created_by, created_at and soft-delete fields
(never hard delete), and every edit is saved in an activity log.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/92bf7cea-087d-4fa5-9b45-0f322f5dc133).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
