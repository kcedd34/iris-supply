# RushDesk details

## Rules

### On-time delivery (task 1)

A delivered supply shipment is **on time** when it reached the dock on or before the **requested delivery date of its purchase order**. Only the calendar day counts, not the time of day. `onTimeToleranceDays` (default 0) forgives a few days if you want a looser rule.

For each delivery RushDesk also keeps the days late, the days from order to dock, the days the buyer asked for, and whether the supplier missed the date it had committed to itself. They live in `RushDesk_Data.DeliveryFact`, are computed with Embedded Python (`rushdesk/delivery.py`) and are the source of the cube `SupplierDeliveryCube`.

| Supplier | Delivered | On time |
|---|---|---|
| Ribbon & Box Packaging | 269 | 97.4% |
| North Pole Confections | 304 | 94.4% |
| Harvest Hollow Nut Co. | 259 | 92.7% |
| Cocoa Ridge Chocolatiers | 276 | 89.5% |
| Golden Oven Bakery | 292 | 63.7% |
| Prairie Crunch Snacks | 267 | 59.6% |

Business KPIs registered with SCO (`GET /api/SC/scbi/v1/kpi/values/{name}`; add `?expandDimension=supplier` for one value per supplier):

| KPI | Meaning |
|---|---|
| `RushDeskSupplierOnTime` | Share of deliveries on time. Watching below 90, warning below 80 |
| `RushDeskLateDeliveries` | Number of late deliveries |
| `RushDeskDampHoursAhead` | Forecast hours at or above the humidity limit |
| `RushDeskPeakHumidity` | Highest forecast humidity |

### Next lot (task 2)

`GET /api/rushdesk/v1/items/{id}/next-lot?asOf=&minDays=`

A lot is considered, in this order:

1. **Expired**: expires at or before the as-of moment. Skipped.
2. **Empty**: nothing available (quantity minus reserved). Skipped.
3. **Too soon**: expires before as-of plus `minDays` (21 by default). Skipped. A lot that expires exactly 21 days out can ship.
4. **Eligible**: everything else.

The answer is the eligible lot with the earliest expiration, ties going to the larger lot. It carries the next two lots as alternatives, the counts of what was skipped and why, where the lot sits (zone and bay) and the humidity risk of that spot. When nothing qualifies the status is 404 with `no_eligible_lot` and a sentence that names the next lot to expire. Unknown items are `item_not_found`; a bad `asOf` is a 400.

Related routes: `/items/{id}/lots` (every lot with its verdict), `/lots/expiring`, `/baskets/{id}/pick?qty=` (a pick list from the bill of materials, oldest first, with what is short).

### Humidity (task 3)

Hourly relative humidity for the warehouse coordinates (`40.264, -76.795`) is read from Open-Meteo (22 days back, 16 ahead) by the `RushDesk.WeatherService` item of the SCO production, every hour and on demand. If the call fails and the mode is `auto` (the default), `RushDesk.ReplayOperation` supplies the recorded series in `data/weather/harrisburg-hourly.csv`, which holds real readings from 2026-11-20 to 2026-12-26. Readings are stored as the SCO custom object `WarehouseHumidity`.

A **damp spell** is a run of hours at or above 80%, joined to the next run when less than 6 dry hours separate them, with at least 6 damp hours in total. A spell that is running or starts within 72 hours raises an SCO issue:

| Field | Value |
|---|---|
| `uid` | `HUM-<start hour>-<location>`, so a spell never raises two issues |
| `severity` | 1 (critical) when the peak reaches 90% or the spell lasts a day or more, otherwise 2. SCO bands 1 and 2 as High |
| `urgency` | 1 when running, 2 when it starts within a day, otherwise 3 |
| `issueData` | start, end, hours, peak, lots at high risk, the first three products to move |

Issues are updated when the forecast changes, closed when the spell has passed or the forecast drops it, and raised again if the forecast returns after a close.

**Which lots are at risk.** Each lot sits in a warehouse zone with an exposure to outside air from 0 (sealed) to 1 (open). The air in a zone is the building baseline of 45% pulled towards the outside value by the exposure. A lot's risk is how far that air is above 55% (lost at 95%), scaled by how sensitive the product family is. The dock doors (0.85) reach 88% when it is 96% outside; the climate cage (0.05) stays at 47%.

### Dashboard (task 4)

- The web interface at `/rushdesk/`: brief, suppliers, next lot, humidity, orders and revenue, what if, issues, production errors.
- An IRIS BI dashboard `RushDesk/Warehouse` with eight widgets: seven over `SupplierDeliveryCube`, `WarehouseHumidityCube` and the SCO cubes `ProductInventoryCube`, `SalesOrderLineCube` and `SalesOrderCube`, and a table of production errors by host from the KPI `RushDesk Production Errors`.

Late store orders are open orders whose committed delivery date is after the requested one, or whose requested date has already passed.

### Today's list

Each item on the Monday brief carries the money it protects, and the list is sorted by it, largest first. Items marked done sink to the bottom.

| Item | Dollars at stake |
|---|---|
| Call a supplier | Purchase orders on the road that are projected late |
| Short on stock | Store orders that depend on the missing part |
| Damp air | Purchase cost of the lots at high risk in the spell |
| Expired stock | Purchase cost of the expired units (average price per unit from the purchase order lines) |
| Store orders | Store orders promised after the requested date |

**Mark done** closes the SCO issue behind the item through the SCO issue API, with the note `Marked done in RushDesk`. Damp-air items already have their issue (`HUM-...`); the others get one on demand (`RD-...`, category and severity from the item). A damp-air alert closed this way is not raised again by the weather refresh. Only issues with those two prefixes can be changed from the API. **Reopen** sets the issue open again.

## What-if planning

One engine answers both questions. It takes the open store orders due within 21 days, oldest ship date first, and covers each line whole or not at all: every part of the basket (from the bill of materials) comes from the lots that are on the shelf, or have arrived, on the line's ship day and still have the minimum shelf life that day, oldest expiry first. Lines already overdue are judged as of now.

- **A receipt arrives** (`GET /v1/simulate/receipt`): runs the plan twice, with and without a hypothetical lot, and lists the lines that start to ship, the lines that give way (earlier lines take the lots they would have used), what still blocks orders and a fingerprint of inputs and outcome (`receiptId`). A receipt ships from its arrival date until `minDays` before it expires. With exactly `minDays` left on arrival it ships that day only; one day less cannot ship. By default only stock on the shelf counts; `inbound=true` adds the shipments on the road, whose shelf life the data does not give, so they are treated as fresh.
- **Shipments run late** (`GET /v1/simulate/delay`): delays the shipments on the road by 0 to 14 days and reports, for each delay, the lines that could ship on time and no longer can. With the CrunchCo data every part is supplied by four to six suppliers, so one supplier alone is absorbed by the others; everyone late at once breaks orders after a single day.

- **Fix the shortage** (`GET /v1/shortage?slipDays=7`): plans the open lines on the stock plus the shipments on the road, each `slipDays` later than promised, and lists the parts that block lines: units missing, lines and dollars held, and how many lines that part alone holds (`freesAlone`). For each part it ranks the suppliers that delivered it before, from their own history: on-time share, typical lead time (median days from purchase order to arrival) and a cautious one (the 9th delivery in 10). `recoverLines` counts the blocked lines an order placed today would still reach, because the goods arrive on or before the line's ship day. When the lead time is longer than the days left, it says so instead of listing a supplier that cannot help. From a supplier row, **Test this receipt** opens the receipt simulator with the part, the units and the arrival day filled in. Nothing is ordered.

All three are read-only.

## Hold a lot

`GET /v1/simulate/hold?item=PART002[&lot=LOT-BC683E3B]` answers what a quality hold would cost. The open orders due in the window are covered twice, with every lot on the shelf and again without one lot, by the same allocation as the receipt test. With `lot` the answer is the order lines that lose their cover (`loss` is the net: lines that give way minus lines that pick up the stock the held lot would have used, reported as `lostCount` and `gainedCount`). Without `lot`, every in-stock lot of the item is tried and ranked by the order value that would stop shipping, which is the order to inspect them in. On the snapshot, holding `LOT-BC683E3B` of Peppermint Bark stops 16 order lines worth $824.84, and the other five lots can be held without losing an order. Nothing is held, reserved or written.

## Which truck first

`GET /v1/simulate/trucks` adds every shipment that has not arrived to the stock on hand, one at a time, and covers the open orders again. A shipment is ranked by the order value it frees, then by orders and arrival. `displacedLines` counts lines that were covered before and give way, because an earlier ship-by line that is now covered takes their stock. On the snapshot 45 of the 110 shipments free at least one order; the first is Cocoa Ridge Chocolatiers, three days late, which frees 138 orders worth $9,663. Shipments are treated as fresh on arrival, as in the other what-if tests.

## Minimum of a receipt

`simulate/receipt` returns `minimum`: the fewest whole units that still cover every line the full receipt freed, found by halving the range and checked at the end. A receipt of 500 candy canes frees the same lines with 281. `null` when the receipt frees nothing.

## Stop buying

`GET /v1/purchasing/covered` lists parts whose usable stock on hand (lots with the shelf life to ship) is at least what the open orders due in the look-ahead need, and for which no order line is blocked. Shipments on the road are not counted, because they can slip. For those parts it lists the purchase order lines that have not shipped yet (ordered less what is on a supplier shipment) with units and value. On the snapshot that is 10 parts and 208 lines worth $332,991 at the default 21 days; a longer look-ahead only shrinks the list. Nothing is cancelled.

Each part also carries a stress check: it is **safe to stop** when the stock that still has the minimum shelf life plus seven days covers the same demand, and **borderline** otherwise (push the line out rather than cancel it). `bySupplier` totals the unshipped lines per supplier, which is the list of who to call.

## Decide by

Every action on the brief carries `decideBy`, a short sentence: the next order that must ship for a supplier call (or "Overdue since" when that date has passed), the next delivery for a short basket, the hours left before damp air arrives, and "Today" for expired stock and late orders.

## Can we promise it

`GET /v1/simulate/promise?item=PROD007&qty=1000&by=2026-12-18` answers whether a new request can ship by a date. The open order lines due by that date are allocated first, in ship-by order, and the request goes last. Then each shipment on the road is delayed by a number of days drawn from its own supplier's past lateness (days after the requested date, from the delivered shipments), and the plan is rerun 80 times. `oddsPct` is the share of runs in which the request is covered whole; `onPlan` says whether it is covered when every shipment arrives on its estimated day; `limiting` lists the parts that blocked it and in what share of runs. `ladder` repeats the question at 50%, 75%, 125% and 150% of the quantity, and `biggestSafe` is the largest of those with odds of 80% or more. The draw is seeded from the question, so the same question gets the same answer. The history already counts lateness against the requested date, so an estimated arrival that is itself late is delayed again: the odds lean cautious. Nothing is written to SCO.

## MCP server

`mcp/rushdesk_mcp.py` speaks MCP over standard input and output and calls the REST API with the demo sign-in (`RUSHDESK_USER`, `RUSHDESK_PASSWORD`). A rejected token is renewed once. API refusals (a viewer marking done, an unknown basket) come back as tool errors with the API's own message.

## Activity log

Tracking an action, marking it done and reopening it are written to `^RushDesk.Log` with the signed-in user and the open RushDesk issues (count and dollars at risk) before and after. `GET /v1/activity` returns the latest 100 (the log keeps 500). A failure to log never fails the change itself.

## Print sheet and number definitions

**Print** on the brief prints one sheet: the headline, every open action with a box to tick, who to call and a ruled line for notes, and the suppliers by on-time share. The sheet exists in the page only while the browser prints (`beforeprint`, or the print media), so screen readers and text search never meet it twice. Closed actions are left off. **How these numbers are computed** (under the five figures) gives the definition and the counts behind each one, for example the delivered shipments that reached the dock on or before the requested date.

## Weather feed status

`GET /v1/humidity` returns `feed`: `ok` when the newest stored reading is no more than three hours behind the as-of moment (forecast hours count as ahead), `stale` when it is older, `empty` when nothing is stored. A quiet forecast is not read as dry air: the brief and the humidity page warn, and the peak-humidity figure says "No data" instead of "Dry".

## Sign-in

The interface and the API ask for a user name and a password. The application is stateless (a web session would hold a Community Edition licence unit), so signing in returns a signed token that the browser keeps in `localStorage` and sends as `Authorization: Bearer`. Code: `src/python/rushdesk/auth.py` (pure Python, no IRIS needed to test it).

- **Passwords** are PBKDF2-SHA256 with a random salt and 120,000 iterations, kept in the global `^RushDesk.Auth`. **Tokens** are HMAC-SHA256 signed with a secret generated on the first run, valid for 12 hours, and refused when forged, expired, or when the account is gone or changed role.
- **Roles.** `manager` can change things (mark done, refresh the weather). `viewer` can only read: the interface disables the buttons and the API answers 403.
- **Lockout.** Five wrong passwords lock that account for five minutes (429 with `Retry-After`). The entrance proxy also limits the sign-in route per address. An unknown user and a wrong password give the same answer, in the same time.
- **Public routes:** `/v1/health`, `/v1/openapi`, `/v1/auth/config` and `/v1/auth/login`. Everything else answers 401 without a token.
- **Demo accounts**, created on the first install and never overwritten: `demo` / `demo` (manager) and `guest` / `guest` (viewer). The sign-in screen offers them while they still use the demo password.
- **Your own accounts:** `do ##class(RushDesk.Install.Users).Set("sam","a good password","manager")` in the `SC` namespace. To switch sign-in off: `set ^RushDesk.Config("auth")="off"`. To hide the demo accounts from the screen: `set ^RushDesk.Config("authHint")="off"`.

## API page

The API page reads `/v1/openapi` and lists every read route with its parameters filled from the examples. Open one, change the values, send it, and the response and the `curl` line appear. Routes that change SCO are listed but not offered.

## Standup text

On the brief, **Copy as text** puts the open items of *Do these first* on the clipboard: rank, dollars at stake, who to call with the phone number, and a short draft message for the supplier contact. Items already marked done are left out. The app sends nothing.

## Production error statistics (idea DPI-I-772)

`GET /v1/production?hours=168` reads the event log of the running production (`Ens_Util.Log`: errors, warnings, alerts, asserts) and the message headers that ended in error, and returns totals, per-hour or per-day counts, every configured host with its counts and last event, and the most frequent messages. The web role has `SELECT` on `Ens_Util.Log`, `Ens.MessageHeader` and `Ens_Config.Item` only. The KPI `RushDesk Production Errors` (`RushDesk.Production.ErrorsKpi`) runs the same count by host for IRIS BI and sits on the warehouse dashboard.

## Visual identity

RushDesk looks like the paper of a loading dock, not a generic dashboard.

- **The ticket.** *Do these first* is a queue of pick tickets. The left stub carries the rank (red for the most urgent, yellow for the next), the right stub carries the dollars at stake and the buttons, and a perforation separates them. Marking a ticket done stamps it *Done*; reopening takes the stamp off.
- **Type.** One family, Archivo, self-hosted. Its width axis does the work: narrow and heavy for titles and figures (the voice of a shipping label), normal width for reading. Figures are tabular. Labels are sentence case, never tracked capitals.
- **Colour.** Dock navy for ink and the side rail, frost grey for the page, label white for surfaces, tape yellow for the brand, the active item and primary actions in the dark theme, candy red for risk, pine for done. The dark theme is a night-shift variant of the same palette.
- **Lot stickers.** The next lot is shown as a date-code sticker, and the logo is a hang tag.
- **Access.** Every colour pair is checked by the accessibility tests in both themes. Focus is a double ring that stays visible on light, dark and the navy rail. Motion is limited to the stamp and respects the reduced-motion setting.

## Moving in time

Every query takes `asOf`. With no value the application uses the dataset snapshot, Friday December 11, 2026 09:00. `RushDesk.Config` holds the other settings (`clock` = `live` follows the server clock, `weatherMode` = `live`, `replay` or `auto`, the limits above).

## Data model additions

Created through the SCO data model API, each with its own REST endpoints:

| Object | Purpose |
|---|---|
| `WarehouseHumidity` | Hourly readings |
| `WarehouseZone` | Zone name and exposure |
| `LotPlacement` | Zone and bay of each inventory lot |
| `SupplierContact` | Who to call |
| `HumiditySensitivity` | How each product family reacts to damp air |

The CrunchCo CSV files use their own column names. `rushdesk/loader.py` maps each one to its `SC_Data` column explicitly and skips rows already loaded, so installing twice adds nothing.

## Running the tests

```bash
python3 -m pytest tests/python                 # business rules on the real dataset, no IRIS needed
docker compose up -d --build
scripts/test-objectscript.sh                   # inside the running container
cd frontend && npm test                        # components
cd frontend && npx playwright install chromium && npx playwright test    # BASE_URL=... for another host
```

## Notes on the SCO Community Edition

- The Community Edition has a small licence. The RushDesk web applications are stateless so that visitors do not hold licence units.
- `docker compose down -v` also removes the data volume: use it to reinstall after pulling a new version.
- The default password of `SuperUser` is `SYS`. Set `SCO_ADMIN_PASSWORD` before starting to change it.
