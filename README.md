# AT-WMS: Agri Technovation Warehouse Management System

A warehouse management system for Agri Technovation's blending sites. It tracks open purchase orders and inbound shipments, receives and labels every pallet, bag, drum and IBC with a licence plate (LPN), and keeps stock in quarantine until QC releases it. It directs putaway with dangerous-goods segregation and runs production: staging, scanning materials into the tank, filling 20 L cans and 1000 L IBCs, finished-goods release and dispatch. Traceability runs from the raw-material supplier batch to the customer and back.

**The core rule:** nothing that QC has not released can be allocated, picked, added to a tank or shipped. Every scan goes through one QC gate. A refused scan turns the scanner red, beeps, changes nothing, and is logged.

Proof of concept, piloted at **Dimbulah (AU-DB)**; all 9 sites are set up. Next.js 15 on Vercel, MongoDB Atlas.

## What it does

| Area | Features |
|---|---|
| **Dashboard** | Open and overdue POs, arrivals this week, QC queue with waiting time, blocked scans, tank status, expiring stock, storage use by zone |
| **Open orders** | POs with lines and outstanding quantities; shipping milestones (confirmed, shipped, at port, customs, arrived); inbound shipments covering several POs; CSV/Excel import; blocked suppliers cannot be received from |
| **Receiving** | Against a PO or unplanned (with a reason); delivery checks from the QC-INC form; per line: supplier batch, dates, COA, pallets × quantity and packaging. Creates the AT batch and its LPNs in QUARANTINE, putaway tasks, an inspection, and labels ready to print |
| **Labels** | 100 × 150 mm LPN, location, retention-sample, finished-goods and RELEASED labels with Code 128 and QR, and a dangerous-goods panel; browser print or ZPL for Zebra; print and reprint log |
| **Quality** | Digital QC-INC inspection: delivery, packaging, COA against spec limits (worked out from the spec ± tolerance), pH and colour checks, COA and photo upload. Release only when every check passes, with a password e-signature; concessions by the QC manager only. Holds on batches, LPNs or locations; sampling logbook with 2-year retention; versioned specs; in-process and finished-goods QC; blocked-scan log |
| **Storage** | Directed putaway: quarantine zone for unreleased stock (optional), dangerous-goods classes only in compatible bunds, capacity; moves, splits, merges; location generator and labels |
| **Inventory** | By item, batch, LPN and location; full history of every LPN; adjustments with reason codes and an approval threshold; blind cycle counts with variance approval; expiry, retest and reorder alerts; the append-only ledger |
| **Production** | Versioned recipes (BOM, addition order, tolerances, in-process checks); production orders with kg ↔ L conversion; FEFO allocation of released stock only; pick tasks to staging; scan-to-tank through the QC gate with tolerance checks; in-process checks; operator sign-off; supervisor verification by a different person; filling into cans, drums or IBCs as finished-goods LPNs in quarantine; printable batch record |
| **Outbound** | Sales orders; FEFO allocation of released finished goods; pick to dispatch; dispatch checklist (product, batch, quantity, labels, packaging, leaks, photos, documents) with supervisor signature; delivery note |
| **Traceability** | Search any LPN, batch, supplier batch or PO; trace back to suppliers or forward to every batch and customer reached (recall report) |
| **Scanner app** (`/m`) | Status check (big green, amber or red), putaway, move, pick, add to tank, blind count, LPN lookup. Works with Zebra keyboard-wedge scanners and phone cameras |
| **Admin** | Sites and site settings, locations, items, suppliers (approval status), customers, container types, reason codes, users and roles, `RAW_DETAILS` import |
| **Audit and reports** | Audit log with before and after values; supplier scorecard; CSV export of every list; nightly housekeeping (expiry, retest, overdue POs, sample disposal) |

## Roles

| Role | Can |
|---|---|
| Administrator | Everything |
| Site manager | Everything except QC decisions, specs and users |
| Warehouse operator | Receive, put away, move, pick, count, adjust (within the threshold), ship, print labels |
| QC inspector | Inspect, move, print labels |
| QC manager | Inspect, release, concessions, holds, specs, audit log |
| Production operator | Floor work plus adding to tanks, checks, sign-off, filling |
| Production supervisor | Plan and verify production, approve dispatch and count variances, plus floor work |
| Viewer | Read open orders and traceability |

The matrix is in `src/lib/auth/permissions.ts`; every API route checks it.

## Getting started

Production deployment and first-run set-up: see [docs/OPERATIONS.md](docs/OPERATIONS.md).

Local development needs Node 20+ and a MongoDB replica set (Docker shown):

```bash
docker run -d --name wms-mongo -p 27017:27017 mongo:8 --replSet rs0
```

```bash
docker exec wms-mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
```

```bash
cp .env.example .env.local && npm install
```

```bash
npm run seed -- --demo && npm run create-admin -- admin "Local Admin"
```

```bash
npm run dev
```

Open http://localhost:3000 for the desktop app and http://localhost:3000/m for the scanner.

## Tests

| Command | What it covers |
|---|---|
| `npm run typecheck`, `npm run lint` | TypeScript and ESLint |
| `npm test` | 85 unit and integration tests against a real MongoDB replica set: unit conversion, spec limits, QC decision rules, every QC gate code, FEFO, putaway rules, number formats; and the whole flow from receipt to dispatch, including a refused pick of quarantined stock, two simultaneous picks of one pallet, the database validators refusing bad documents, and the ledger balancing |
| `npm run build && npm run e2e` | A real browser against the built app: set-up page, sign-in, every page, then receive → label → QC release → scanner putaway → refused pick of quarantined stock → pick → add to tank → checks → four-eyes verification → fill → FG release → dispatch → trace. Desktop and phone sizes, with screenshots |

## Project layout

```
src/db/          MongoDB client, collection schemas (validators + indexes), migrations, counters, seed data
src/domain/      Business rules: receiving, qc, qc-gate, putaway, allocation, picking, production,
                 outbound, trace, inventory, labels (barcodes + ZPL), uom, housekeeping
src/lib/         Auth (sessions, passwords, permissions), API helpers, label jobs
src/app/(app)/   Desktop pages            src/app/m/      Scanner pages
src/app/api/     Route handlers           src/app/print/  Labels, QC form, batch record, delivery note
scripts/         db-migrate, seed, create-admin, import-raw-details, gen-data-model
tests/           unit/, integration/, e2e/
docs/            DATA_MODEL.md, OPERATIONS.md
```

## Documentation

- [docs/DATA_MODEL.md](docs/DATA_MODEL.md): design rules, document numbers, how collections relate, status lifecycles, the QC gate, site settings, and a generated reference of every collection's fields and indexes.
- [docs/OPERATIONS.md](docs/OPERATIONS.md): environments, environment variables, deployment, first run, scanners and label printers, routine checks, recall and QC procedures, security.

## Not in this POC

ERP integration (CSV/Excel import for now), Microsoft 365 single sign-on, offline scanning, direct network printing to Zebra printers (ZPL download for now), weighbridge and scale integration, and Atlas backups (need an M10 cluster).
