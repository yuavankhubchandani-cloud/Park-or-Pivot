# Phase 1 report: reliability and accuracy

- **Branch:** `phase1-reliability`, starting from `main` at c528274.
- **Status:** not merged and not deployed. The public site still runs `main`.
- **Test date:** 2026-12-08.
- **Where tests ran:**
  - Headless Chromium against the local branch.
  - Clocks fixed at Mon 2026-12-07 2pm NYC, unless a row says otherwise.
  - Live OpenStreetMap routing and NYC address search.

## Implementation summary

| Change | Why (brief section, finding) | Where |
|---|---|---|
| Sign rules, street-cleaning dates, the time-of-day estimate and every clock are now read in **New York time**, whatever time zone the device is set to. | §7, §23. Before, a browser in another time zone (as AI test agents often use) evaluated legality at the wrong hour. | `index.html`: `nyc()`, `blockStay`, `autoWhen`, `clockAt`, `clockText` |
| **NYC-only destination search.** Searches naming another state or a non-NYC city ("Boston, MA", "Hoboken, NJ", "Jersey City") are rejected with a message. Place results outside the five boroughs (e.g. Westchester) are dropped. | §9, the Muse "Boston, MA" → Boston Consulting Group finding | `outsideNYC`, `photonItems` |
| **Enter never silently takes the first match.** With several matches it highlights the first and asks the driver to confirm. An empty or too-short search explains what to type. | §9, §20, Muse: Enter behavior inconsistent and empty searches gave no feedback | `addrKey`, `addrNote` |
| **Full destination address** shown on the trip screen before planning. | §9 | `tripScreen`, `geoItems`, `photonItems` |
| Fixed a bug that **dropped NYC places tagged "NY"** instead of "New York" (e.g. Barclays Center). | §9, found during this audit | `photonItems` |
| Each search service gets **4 seconds**, so a slow service can't block the other's results. | §31. During testing the Photon place search was taking over 2 minutes, which hid NYC GeoSearch's address results too. | `searchAddress` |
| **Arrival status replaces "On time: Yes".** The new labels are: estimated on time with minutes to spare; tight; on time only if you switch at the limit; uncertain; expected late. The status also appears on the recommendation card. | §8, §19, DOT: "On time: Yes" shown at a 44% chance | `arrival()`, comparison table, card |
| **2-minute reserve** added to the circling cutoff: limit = time available − (backup time + drive to backup) − 2 min. | §8 | `limitFor`, `BUFFER` |
| **Tight options don't win over dependable ones.** An option with 2 min or less to spare only wins when nothing on time leaves more, and the card says when a cheaper option lost for this reason. | §8, §19, ChatGPT Work's Barclays finding. Re-tested: at 15 min, farther out (free, 0 min to spare) had been chosen over the garage (9 min to spare). | `calc`, `answer` |
| **No exact chance percentages.** The modeled chance is shown as low, moderate or fair and labeled "a model, not a measurement". Percentages were removed from the card, the "When to pivot" panel and the chart tooltips. | §11, false precision | `chanceBand()` |
| **Ticket-risk probabilities removed** from recommendations, the comparison table and the text. Only verified-legal blocks are offered, so the 3% and 6% figures had no basis. | §11, §12, §17 | `calc`, `compareHTML`, `KEY_LINE` |
| A **sign reminder on every recommendation card**: legal by the records is not a guaranteed space, check posted signs and temporary restrictions. Garage cards say the price and space are not confirmed. | §7, §13 | `answer` |
| Layout fixes at 320 px: comparison cells wrap, and the long recommendation heading fits. | Found by the user simulation | CSS |
| **Data provenance audit:** every source and number, with what kind of value it is, its date, coverage and limits. | §13 | `DATA_SOURCES.md` |
| New checks: `tools/phase1-checks.js` and `tools/phase1-scenarios.js`. The simulator now applies the dependable-buffer rule and names the element that overflows. | §36 | `tools/` |

## Testing results

| Issue | Test scenario | Previous behavior | Updated behavior | Result |
|---|---|---|---|---|
| Out-of-city search | K: "Boston, MA", "Philadelphia, PA", "Hoboken, NJ", "Jersey City" + Enter | "Boston, MA" became Boston Consulting Group in Chelsea | Rejected: "outside New York City", no plan made | PASS |
| Empty search | K: Enter on an empty box | Nothing happened | Explains what to type | PASS |
| Ambiguous search | K: "barclays center" (7 matches) + Enter | First match taken silently | Asks to confirm the highlighted match; a second Enter takes it | PASS |
| Full address before planning | K: pick Barclays Center | Name only | Name plus "Barclay's Center, Brooklyn, 11217" | PASS |
| NYC places tagged "NY" | Barclays Center via place search | Dropped | Shown | PASS |
| Slow search service | Address search with Photon slow | No results until both services answered (over 2 min) | GeoSearch results shown within about 4 s | PASS (5 regression searches) |
| Time zone | A UTC device at 19:00 UTC Mon | Signs read at 7pm | Signs read at 2pm NYC | PASS |
| Conditional arrival | A: Met, 2 hrs, 15 min | Garage plus "On time: Yes" on uncertain options | Garage, "Estimated on time, about 10 min to spare (garage space not confirmed)"; street shows "Expected late" | PASS |
| Conditional arrival | E: Barclays, 30 min | "On time: Yes" for circling | "On time if you switch at 7 min … Not guaranteed" | PASS |
| Tight buffer and explanation | E: Barclays, 15 min | Farther out (0 min to spare) chosen with no reason given | Garage (9 min to spare), and the card says why: "Parking farther out would cost less (free) but leaves only about 0 min to spare, too tight to rely on." | PASS |
| Cutoff never exceeds the time available | 576 controlled cases plus 6 neighborhoods × 5 deadlines | Safe, but with no reserve | Safe with the 2-min reserve; 0 unsafe limits | PASS |
| No circling without time to switch | Controlled cases | — | 78 cases switched to the backup | PASS |
| Full-stay legality, partial curbs | C: FiDi; Midtown 9 hrs from 5:45am; all neighborhoods | Already fixed in c528274 | Still holds: 74 blocks across 14 neighborhoods re-checked independently, 0 failures | PASS |
| Walk limit | F: Bushwick, 5 min, all deadlines; 200 CPW, 5 min | Already fixed | Still holds | PASS |
| Walking accuracy | B: 200 CPW garage route compared with an independent OSRM route | Already fixed | Matches (6 vs 6 min) | PASS |
| Unsupported location | I: 1 Aviation Rd | Already fixed | Still "No recommendation here", no unrelated neighborhood | PASS |
| Delivery and double-parking removed | N | Already removed | Still removed | PASS |
| One trip per plan; savings unchanged by "Found a spot" | L | Already fixed | Still holds | PASS |
| Layout, errors, contradictions | 30 random users × 2 runs (8 phone sizes, varied settings and clocks) | 2 overflow cases at 320 px | 0 findings in both runs | PASS |
| Midtown venues | D: Madison Square Garden, Empire State Building | — | Not run separately. Midtown is covered by the regression suite only. | PARTIAL |
| Other boroughs coverage tiers | J: Queens, Bronx, Staten Island | — | No supported / partial / unsupported tiers yet | UNVERIFIED |
| Timer under interruptions | L: minimized browser, locked screen, lost connection | — | Not tested on real devices. The timer already uses timestamps, but background alerts are unverified. | UNVERIFIED |
| Daylight saving and overnight | M | — | Overnight stays roll over correctly. A stay that crosses a clock change is off by an hour for that night. | PARTIAL |

**Totals for this revision:**
- Regression suite (`tools/regression.js`): **41/41**.
- Phase 1 checks (`tools/phase1-checks.js`): **9/9**.
- User simulation (`tools/simulate-users.js 30`, two runs): **0 findings**.

Passing software tests does not show that street spaces are actually available, or that the app is accurate on real streets.

## Remaining limitations

- **Neighborhood attribution:** an address is matched to its nearest studied neighborhood. Barclays Center uses Park Slope's search-time estimate, not Downtown Brooklyn's. This affects §28 and the search-time estimate.
- **Search times and meter rates** are team assumptions, not measurements. The chance bands are uncalibrated.
- **Garages:** no opening hours, no confirmed prices except 25 SpotHero "from" rates, and no availability.
- **Coverage classification** (§2: supported, partial, unsupported) is not implemented beyond the 2 km "outside coverage" rule.
- **Insights still includes a modeled ticket cost** in its simulation. The live recommendation no longer uses one.
- **Daylight saving:** a stay that crosses the clock change is off by an hour that night.
- **Fixed assumptions, not measured:** drive time to the backup, garage entry time and the 2-minute reserve.
- **External services:** OSRM, Valhalla, Photon and GeoSearch are free volunteer or city services with no service guarantee. There is no API cost today.
- **Phase 2 items not started:** personal search tolerance (§15), the farther-out option often being unavailable (§14), cost breakdown (§17), garage detail (§18), and trip settings carrying over (§21).

## Deployment readiness

1. Ready for internal testing: **yes**.
2. Ready for supervised stationary prototype testing: **yes**, with the limits above stated to testers.
3. Ready for controlled field validation: **no**. It first needs coverage tiers, device timer testing and the Phase 2 search-tolerance setting.
4. Ready for public real-world use: **no**.

The recoverable version is `main` at c528274, which is what the live site runs. This branch has not been merged or deployed.

## Next phase

Review this report first. Proposed Phase 2 order:
1. Personal search tolerance (§15).
2. Why "park farther out" is so often unavailable (§14).
3. A clear cost breakdown, separating what you pay from the time cost (§17).
4. Garage detail and price-source labels (§18).
5. Reset or confirm trip settings when starting a new trip (§21).
6. Neighborhood attribution and coverage tiers. These are carried over from Phase 1.
