# RushDesk

**Monday morning for a warehouse manager, built on InterSystems Supply Chain Orchestrator.** It answers the three questions Sam has before the first coffee: who do I call, which lot do I pack, and what do I move before the damp air arrives.

## TL;DR

- One command starts the Supply Chain Orchestrator Community Edition with RushDesk installed: `docker compose up -d --build`, then open <http://localhost:8080>.
- **Supplier KPI:** on-time delivery by supplier from purchase orders and supply shipments, as an SCO analytics cube and Business KPI.
- **Next-expiring lot API:** `GET /api/rushdesk/v1/items/{id}/next-lot` returns the in-stock lot that expires next, skipping expired lots and lots inside the three-week shipping window.
- **Humidity alerts:** hourly weather for the warehouse is ingested through the SCO production, and every damp spell becomes an SCO issue that names the lots to move.
- **Warehouse dashboard:** a web interface for Sam, plus an InterSystems IRIS BI dashboard over the SCO cubes. Today's list is ranked by the money at stake, and an item can be marked done, which closes its SCO issue.
- **What if:** test a receipt (does it ship, and which orders does it free?), hold a lot for inspection (which orders lose their cover, and which lot to inspect first?), a late supplier (how many days before orders break?) or fix a shortage (which part is missing and which supplier can still deliver it in time?), see which shipment on the road to chase first, or which purchase lines can wait because the shelf already covers them. A receipt also says the fewest units that cover the same orders. Nothing is written to SCO.
- **Activity:** every action tracked, marked done or reopened from the screen is logged with who did it and the open list (count and dollars) before and after.
- **Copy as text and Print:** the *Do these first* list as a standup message, or as one printed sheet with a box to tick for every action. Each headline number can be traced to its definition and counts.
- **Sign-in:** a custom sign-in screen with a user name and a password, signed tokens, a read-only role and a lockout. Demo accounts: `demo` / `demo` and `guest` / `guest` (read only).
- **Production errors:** errors, warnings and alerts of the SCO production by host and over time, also as an IRIS BI widget.
- Works offline: if the weather service cannot be reached, a recorded series of real hourly readings is used.

![The Monday brief](docs-assets/brief.png)

![What if: a receipt arrives](docs-assets/what-if.png)

![What if: which lot to inspect first](docs-assets/hold-a-lot.png)

![What if: which shipment on the road to chase first](docs-assets/which-truck.png)

![What if: purchase lines that can wait](docs-assets/stop-buying.png)

![What if: the odds of shipping a quantity by a date](docs-assets/can-we-promise.png)

![Activity: what changed and what it did to the open list](docs-assets/activity.png)

![Sign in](docs-assets/login.png)

## For judges: two minutes

1. Open the demo: **http://109.123.244.170/** and sign in with **`demo` / `demo`** (the screen offers it with one click; `guest` / `guest` can only look). Video: **https://youtu.be/X89LdWS_pA4**.
2. The **Monday brief** opens with the to-do list, biggest money at stake first. Press **Mark done** on an item and its SCO issue closes; **Reopen** undoes it.
3. Open **Next lot**. The packer gets `LOT-111F92EF` for the cookies, with the aisle and bay. The line under it counts the five lots it skipped because they expire inside three weeks.
4. Press **Monday Dec 14, 08:00** at the top. The brief now says the air is damp right now: a 37-hour storm with a 96% peak.
5. Open **Humidity**, press **Show lots at risk** on a spell, then **Refresh weather**. The refresh runs the SCO production and reports which issues it created, refreshed or closed.
6. Open **Issues**. The same alerts are in SCO Issue Management.
7. Open **What if**. On **A receipt arrives**, press **Exactly 21 days left** to see a receipt ship on its arrival day only, then **20 days left** to see it held; the note under the verdict gives the fewest units that cover the same orders. **Hold a lot** ranks the lots of a part by what holding them would cost. **Shipments run late** shows after how many days orders break. **Fix the shortage** shows the part that blocks lines if everything runs a week late, and which suppliers could still deliver it. **Which truck first** ranks every shipment on the road by the orders it would free, and **Stop buying** lists the purchase lines that can wait, marks which parts stay covered under a stricter shelf-life rule, and gives the suppliers to call. **Can we promise it?** answers a store that asks for N baskets by a date with odds, what holds the request back and a ladder of other quantities. Every action on the brief says by when to decide. Then open **Activity** to see what was done and what it did to the open list.
8. Open **Production errors** for the errors and warnings of the SCO production, by host and over time.
9. Press `Ctrl K` anywhere to jump to a supplier, an item or a page.

## Run it

Requirements: Docker with Compose, 8 GB of RAM, 10 GB of disk, internet access for the first build.

```bash
git clone https://github.com/kcedd34/iris-supply.git
cd iris-supply
docker compose up -d --build
```

The first build downloads the SCO image (4 GB) and installs the application in about five minutes. When `docker compose ps` shows the three services up:

| What | Where |
|---|---|
| RushDesk | <http://localhost:8080>, sign in with `demo` / `demo` |
| API description (OpenAPI) | <http://localhost:8080/api/rushdesk/v1/openapi> |
| SCO Management Portal and APIs | <http://localhost:52773/csp/sys/UtilHome.csp>, user `SuperUser`, password `SYS` |
| IRIS BI dashboard | <http://localhost:52773/csp/sys/exp/_DeepSee.UserPortal.DashboardViewer.zen?$NAMESPACE=SC&DASHBOARD=RushDesk/Warehouse.dashboard> |

Port 8080 taken? `RUSHDESK_PORT=8090 docker compose up -d --build`. Other settings are in `.env.example`. To start over: `docker compose down -v`.

Try the API without the interface:

```bash
TOKEN=$(curl -s -X POST -H 'Content-Type: application/json' -d '{"username":"demo","password":"demo"}' \
  http://localhost:8080/api/rushdesk/v1/auth/login | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')
curl -s -H "Authorization: Bearer $TOKEN" "http://localhost:8080/api/rushdesk/v1/items/PART003/next-lot"
curl -s -H "Authorization: Bearer $TOKEN" "http://localhost:8080/api/rushdesk/v1/items/PART003/next-lot?asOf=2026-12-26"
```

## What Sam gets

| Contest task | What it does | SCO features used |
|---|---|---|
| **1. Supplier performance KPI** | On time means the goods reached the dock on or before the purchase order's requested delivery date. Prairie Crunch Snacks (60%) and Golden Oven Bakery (64%) are late too often; the other four are at 90% or better. Each supplier has a contact, a weekly trend, the shipments still on the road and the orders not shipped yet. | Analytics Cube `SupplierDeliveryCube`, Business KPI `RushDeskSupplierOnTime` |
| **2. Next-expiring lot API** | The in-stock lot that expires next, skipping expired lots, empty lots and lots that expire within 21 days. Also lists every lot with its verdict, and builds a pick list for a basket from its bill of materials. | SCO inventory data (`SC_Data.ProductInventory`), IRIS REST API |
| **3. Humidity alerts** | Hourly humidity for the warehouse coordinates from Open-Meteo, stored as SCO data. A spell of 6 or more hours at 80% or above raises an issue. The issue says which lots are at risk, because the zone each lot sits in decides how damp its air gets. | Data Integration (production items), Analytics Cube `WarehouseHumidityCube`, Business KPI `RushDeskDampHoursAhead`, Issue Management |
| **4. Warehouse dashboard** | The Monday brief, suppliers, next lot, humidity, orders and revenue, what-if, issues, production errors. Late store orders, revenue by product, share of expiring stock and the three functions above. Today's list shows the dollars at stake and closes SCO issues. A second dashboard lives in IRIS BI. | Analytics Cube, Business KPI, Dashboard, Issue Management |

How the rules are applied is in [DETAILS.md](DETAILS.md).

## Technology bonuses

| Bonus Title | Proof | Added |
|---|---|---|
| Build Your Own Dataset (3) | `data/extended/` adds warehouse zones, lot placements, supplier contacts and humidity sensitivity, generated by `scripts/generate_extended_dataset.py`. They load as SCO custom objects. | + |
| Embedded Python (3) | Loader, delivery lead times, weather episodes, lot selection, the what-if engine and the brief are Python running inside IRIS: `src/python/rushdesk/` | + |
| Docker Container Usage (2) | `Dockerfile`, `docker-compose.yml`; commands above | + |
| Online Demo (2) | http://109.123.244.170/ , sign in with `demo` / `demo` (or `guest` / `guest`, read only) | + |
| Implement an InterSystems Community Idea (4) | [DPI-I-772](https://ideas.intersystems.com/ideas/DPI-I-772), status *Community Opportunity*: an error statistics visualizer for the production. For Sam it answers "is the data behind this brief healthy?": the **Production errors** page (`/rushdesk/#/production`) shows errors, warnings and alerts per host, over time, and the most repeated messages. Also `GET /api/rushdesk/v1/production` and the KPI `RushDesk Production Errors` on the IRIS BI dashboard. | + |
| Find a Bug in Supply Chain Orchestrator (up to 3) | [sco-bug-reports #63](https://github.com/intersystems-community/sco-bug-reports/issues/63) and [#64](https://github.com/intersystems-community/sco-bug-reports/issues/64), each with steps to reproduce on a clean container | + |
| IPM Package Deployment (2) | Published in the InterSystems Community package registry: `zpm install rushdesk` (version 1.0.0, <https://pm.community.intersystems.com/packages/rushdesk>). The package is described by [`module.xml`](module.xml), and `scripts/test-ipm.sh` installs it on a clean SCO and checks the API. | + |
| Business Intelligence Visualization (3) | **Not claimed.** The bonus takes Power BI or Tableau, and there is no finished report. A Power BI project for the SCO KPI and Data APIs is in [`bi/powerbi/`](bi/powerbi/README.md) as a starting point. An Apache Superset dashboard in `bi/` stays as an extra: <http://109.123.244.170:8088/superset/dashboard/supplier-call-list/> | |
| Complete the Survey (1) | Completed by the author on December 20, 2026, with the contest form <https://forms.cloud.microsoft/r/AGuRKF5Jpn>. | + |
| First Article on Developer Community (2) | https://community.intersystems.com/post/data-monday-morning-rushdesk-intersystems-supply-chain-orchestrator | + |
| Second Article on Developer Community (1) | https://community.intersystems.com/post/what-if-supplier-late-simulations-power-bi-and-two-bugs-supply-chain-orchestrator | + |
| Video (3) | Under 5 minutes, the real application with captions: https://youtu.be/X89LdWS_pA4 | + |

IPM: the package is published in the InterSystems Community registry, so on a running SCO `zpm "install rushdesk"` installs it. `scripts/test-ipm.sh` does the same from this repository on a clean SCO and checks the API. To check that it worked: `curl localhost:52773/api/rushdesk/v1/health` answers `"status":"ok"`, and signing in as `demo` / `demo` at `POST /api/rushdesk/v1/auth/login` returns a token that opens `/api/rushdesk/v1/items/PART003/next-lot` (it names `LOT-111F92EF`). The interface is at `http://localhost:52773/rushdesk/`.

## How it works

```
 Open-Meteo ──► WeatherService ─► WeatherProcess ─► OpenMeteoOperation ─┐   (production items inside SC)
 (or recorded)                         │            ReplayOperation ─────┤
                                       └──────────► HumidityStoreOperation
                                                        │ readings → SC.Data.WarehouseHumidity
                                                        │ spells   → SCO issues (REST API implementation)
 CrunchCo CSV ─► Python loader ─► SC_Data tables ─► SupplierDeliveryCube / WarehouseHumidityCube ─► Business KPIs
                                        │
                   RushDesk.API.Router (/api/rushdesk) ─► Python queries ─► React interface (/rushdesk)
```

- The application lives in the `SC` namespace of the SCO image. Nothing in SCO is patched.
- Every answer is evaluated **as of** a moment. The default is the dataset snapshot (Friday, December 11, 2026). The switcher at the top, or `?asOf=` on the API, moves the whole application.
- Only the interface and the API are public. The SCO portal and its APIs stay on `127.0.0.1`.
- The API needs a token from `POST /api/rushdesk/v1/auth/login`, except health, the OpenAPI description and the sign-in itself. Accounts, roles and how to switch sign-in off are in [DETAILS.md](DETAILS.md#sign-in).

## Ask it from an MCP client

`mcp/rushdesk_mcp.py` is an MCP server (standard library only, no install step) that wraps the REST API with seven tools: `list_actions`, `can_we_ship`, `which_truck_first`, `stop_buying`, `next_lot`, `mark_done` and `reopen`. It signs in like the browser does, so the roles apply: the last two need a manager. Add it to any MCP client:

```json
{"mcpServers": {"rushdesk": {"command": "python3", "args": ["mcp/rushdesk_mcp.py"],
  "env": {"RUSHDESK_URL": "http://localhost:8080", "RUSHDESK_USER": "demo", "RUSHDESK_PASSWORD": "demo", "RUSHDESK_AS_OF": "2026-12-14 08:00:00"}}}}
```

Then ask, for example, "Can we ship 1,000 Winter Wonderland baskets by December 18?"

## Tests

| Suite | Command | Count |
|---|---|---|
| Python (business rules and sign-in, against the real dataset in SQLite) | `python3 -m pytest tests/python` | 236 |
| ObjectScript (installed system: API, sign-in, KPIs, issues, production) | `scripts/test-objectscript.sh` | 11 classes |
| Interface components | `cd frontend && npm test` | 113 |
| End to end, with accessibility checks (Chromium, desktop and phone) | `cd frontend && npx playwright test` | 167 |

## Repository

```
src/RushDesk/       ObjectScript: install, REST router, integration production items, cube definitions
src/python/         Embedded Python modules
data/               CrunchCo dataset, extended dataset, recorded weather, humidity cube definition
frontend/ ui/       React interface and its prebuilt copy
mcp/                MCP server over the REST API
tests/              Python and ObjectScript tests
bi/                 Apache Superset setup
deploy/ docker/     Web gateway, entrance proxy, image build scripts
```

## License

MIT. The CrunchCo dataset in `data/dataset/` comes from the contest starter project, MIT licensed by InterSystems.
