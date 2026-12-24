# MedLog

A private, offline log for medication, stock, symptoms, mood and water. It installs from the browser to the phone's Home Screen.

All data stays on the phone, in the browser's IndexedDB. The app has no accounts, analytics or server. The website only delivers the app's own files.

## Run it

```bash
npm install
npm run dev      # local development
npm test         # dose, stock, schedule, refill and backup rules
npm run build    # production build in dist/
```

Pushing to `main` tests, builds and publishes to GitHub Pages. Set **Settings > Pages > Source** to **GitHub Actions** once.

## Where things are

- `src/logic.ts`: every rule for doses, stock, schedules, refills, check-ins and backups. Pure functions, all tested.
- `src/store.ts`: saves to the phone. Add a new numbered step for a database change; never edit an old one.
- `src/Home.tsx`, `Logbook.tsx`, `Trackers.tsx`, `Inventory.tsx`, `Overview.tsx`: one file per section.

## Rules to keep

- A dose stays unmarked until the user marks it. The app never marks one as missed.
- Marking a dose changes its state and the stock together, once, even on a double tap.
- Missed doses don't change stock.
- Never lose data on an update. Backups carry a schema number.
- Don't change the web address: the phone ties saved data to it.
- Never put personal or health information in this repository. It's public.

MedLog is a record-keeping tool, not medical advice.
