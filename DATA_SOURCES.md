# Data sources and how far to trust them

This file lists every data source and every number Park or Pivot shows. For each one it says where the value comes from, what kind of value it is, when it was last updated, where it applies, and its known limits. In the app's wording:
- **Verified** means checked against an official or published record. It is not a guarantee about the street right now.
- **Estimate** means modeled or assumed.
- **Unknown** means the app has no data.

| What the app shows | Source | Kind | Last updated | Coverage | Known limits |
|---|---|---|---|---|---|
| Street parking rules per block face (no parking, meters, time limits, street cleaning) | NYC DOT "Parking Regulation Locations and Signs" (NYC Open Data `nfid-uabd`), built into `data/tiles/` (445 tiles) by `tools/build-blocks.js` | Official regulatory data | Tiles built 2026-12-06 | All five boroughs | Rules are combined per block face, and the records don't say where along the face each sign applies. A face with any partial restriction (bus stop, loading zone, no standing, permit) is never offered, and neither is a face with an unreadable sign. Not included: hydrants, driveways, short stretches, temporary signs, construction and filming permits. Drivers must check posted signs. |
| Street-cleaning suspension days | NYC DOT alternate side parking calendars, 2026 and 2027 (`data/asp.json`, 91 dates) | Official published calendar | 2026-12-06 | Citywide | Emergency suspensions announced on the day are not included. |
| Garage locations | NYC DCWP active Garage & Parking Lot licenses (NYC Open Data `w7w3-xahh`, 1,756 locations), plus 25 SpotHero listings located with NYC Planning GeoSearch (`data/garages.json`) | Official license records and published listings | 2026-12-06 | Citywide | A license doesn't confirm opening hours, public access, or that a space is free. Opening hours are not in the data. |
| Garage price | SpotHero "from" rates (Dec 2026) where listed, scaled to the stay length. Otherwise a neighborhood estimate. | Published starting price, or estimate | Dec 2026 | 25 listed garages; every other garage uses its neighborhood's estimate | A "from" rate isn't a quote for your stay. The app labels every price "listed from … (estimate)" or "price not published … (area estimate)". |
| Walking time | OpenStreetMap pedestrian routing (OSRM, with Valhalla as a backup) from each block or garage to the exact address | Routed estimate | Live at request time | Citywide | Building entrances aren't modeled. If both routers fail, the app uses straight-line distance × 1.3 and labels the time an estimate. |
| Time to get into a garage | Fixed 4 minutes (`GARAGE_IN`) | Assumption | — | All garages | Not measured. |
| Drive from the circled blocks to the backup | 2 min + a third of the backup's walking time | Assumption | — | All trips | Not measured. Traffic is not modeled. |
| Reserve kept when timing a switch | 2 minutes (`BUFFER`) | Assumption | — | All deadlines | Chosen to absorb small estimate errors, not calibrated. |
| Time to find a street spot | Per-neighborhood values for weekday daytime, weekday evening and weekend, set by the team (`AREAS` in `index.html`), blended with the driver's own logged searches | Neighborhood assumption, plus the driver's own reports | — | 22 neighborhoods | Not measured with field data. No live occupancy. |
| Chance of a spot within the limit | Exponential model using the search-time estimate, shown only as low, moderate or fair | Model | — | 22 neighborhoods | Not calibrated against real outcomes. No exact percentages are shown. |
| Meter rate | Approximate per-neighborhood rate (`AREAS`) | Estimate | — | 22 neighborhoods | Not checked against individual meters. |
| Map colors (green, yellow, red) | Search-time estimate, meters, time limits and street type | Model | — | Blocks with sign data | Shows how hard parking usually is, not occupancy. Gray means no parking right now, from the sign data. "Not verified" means partly restricted or an unreadable sign. |
| Insights: search driving with and without the app | 1,056 simulated trips (`modelCalc`) | Simulation | — | 22 neighborhoods | Not measured results. The simulation still includes a modeled ticket cost, which the live recommendation no longer uses. |
| Insights: share of curb with no parking at 6pm | `data/insights.json`, built from the sign tiles by `tools/build-insights.js` | Computed from official data | 2026-12-06 | 22 neighborhoods | Has the same face-level limits as the sign data. |
| Trips savings | The app's estimate for each trip compared with the neighborhood model | Modeled | — | The driver's own trips | Not measured savings. |
| Destination search | NYC Planning GeoSearch (addresses) and Photon / OpenStreetMap (places), limited to the five boroughs | Published geocoders | Live | NYC only | A matched address does not mean the app has parking coverage there. Addresses more than 2 km from a studied neighborhood get no recommendation. |
| Whether a space is open now | None | Unknown | — | — | The app never claims a space is open. |
