# Phase 2 report: core decision quality

- **Branch:** `phase2-decision`, starting from `main` at 9bdab2f (Phase 1, live).
- **Status:** not merged and not deployed.
- **Test date:** 2026-12-08.
- **Where tests ran:**
  - Headless Chromium against the local branch.
  - Clocks fixed at Mon 2026-12-07 2pm NYC.
  - Live OpenStreetMap routing.

## Implementation summary

| Change | Why (brief section, finding) | Where |
|---|---|---|
| **"Park farther out" now picks blocks the driver can actually walk from.** Before, blocks were picked by straight-line distance at the full walk limit. Street routes run about a third longer, so most picks landed over the limit, and only 6 were routed. Now the app aims inside the limit, routes 12 candidates spread from near to far, and prefers free blocks with shorter walks. | §14. Muse found "farther out" unavailable in all 5 plans. Audit at a 10-min walk limit: available in **14 of 22** neighborhoods before, **20 of 22** after. | `prepare`, `calc`, `tools/pivot-audit.js` |
| **Search limit setting:** "How long I'll look for street parking". Choices are Don't search, 5, 10 or 15 min, or any number from 0 to 45. **Default: 10 min.** It's shown on every trip screen. | §15, Aaron: "I wouldn't circle … for 20 minutes" | Settings, trip screen |
| **The search limit is a hard limit.** The street (or farther out) is never recommended where a spot usually takes longer than the limit. The circling cutoff and the timer never exceed it. If no option fits, the app says "No option fits your limits", names each reason and links to the settings, without loosening the limit. | §12, §15 | `calc` (`tooLong`, conflict `limits`), answer |
| **Explanations match the algorithm.** The card says when the street lost because of the search limit, when farther out lost because of the limit, and (from Phase 1) when a cheaper option lost because it left too little time to spare. | §16 | answer |
| **Cost breakdown** on the card, in a collapsible section: what you pay (estimate), your time (minutes × hourly value, "not a payment"), any lateness penalty ("not a payment"), and the modeled total. The comparison row is renamed "Modeled total". | §17, Muse: prices and totals were inconsistent or unexplained | `costParts`, `costBreakdown` |
| **The cost chart labels the lateness penalty**, e.g. "late after 8 min (+$60 late penalty)", which explains the jump from about $6 to $66 that Muse saw. | §17, §26 | `pivotChart` |
| **Garage details:** cost for the stay length, the stay window (e.g. "about 2:15pm to 4:15pm"), where the price comes from ("SpotHero 'from' rate checked Dec 2026, scaled to your stay; not a quote" or "no published price; estimated from the neighborhood's typical garage rate"), and "Opening hours and spaces: not in our data, check before you go". | §18 | `garageList`, `priceSource`, `stayTxt` |
| **Trip details reset for a new destination.** Picking a new place clears stay length and deadline, and "Show my best option" stays disabled until both are chosen. "Last trip" deliberately keeps its details. Saved limits (walk, search, time value) are shown with a Change link. | §21, Muse: previous trip settings carried over silently | `pickArea`, trip screen |

Already done in Phase 1 and unchanged:
- arrival buffers per option (§19)
- search usability (§20): Enter, empty search, ambiguous matches, NYC-only

## Testing results

| Issue | Test scenario | Previous behavior | Updated behavior | Result |
|---|---|---|---|---|
| Farther out unavailable | `tools/pivot-audit.js`, 22 neighborhoods, 2 hrs, 30 min, 10-min walk | 14/22 available | 20/22 (Midtown and St. George have almost no verified-legal blocks) | PASS |
| Farther out, 15-min walk | Same, 15-min walk | 20/22 | 20/22 | PASS |
| Farther out, 5-min walk | Same, 5-min walk | — | 3/22. Within a 5-min walk there is little room to be "farther" than the nearby blocks; the app says why. | PARTIAL (expected) |
| Search limit 0 / 5 / 10 min | 10 neighborhoods × 4 deadlines, each limit (120 answers) | No such setting; up to 45 min | No recommendation or try-time over the limit; no timer with "Don't search" | PASS |
| No option fits the limits | Bushwick, "Don't search", 5-min walk | — | "No option fits your limits" with a reason for each option | PASS |
| New destination resets trip details | Pick UWS after an all-day / 1 hr+ trip | Old trip details carried over silently | Both choices empty, button disabled until chosen | PASS |
| "Last trip" keeps details | Tap "Last trip" | — | Same stay and deadline as before | PASS |
| Cost breakdown adds up | 5 neighborhoods × 2 deadlines | No breakdown | The parts add up to the total, and the total matches the comparison table in all 10 | PASS |
| Garage price source and hours | UWS | Price shown without its source, hours, or stay window | Source, stay window, and "hours and spaces not in our data" | PASS |
| Phase 1 still intact | `tools/regression.js`, `tools/phase1-checks.js` | — | 41/41 and 9/9 | PASS |
| Layout and logic across random users | `tools/simulate-users.js 30` (8 phone sizes, varied settings and clocks) | — | The first run flagged 16 "logic" items, because the simulator still expected the cheapest option to win even when it broke the search limit. After teaching it that rule, two runs had **0 findings**. That first run also had 3 click timeouts, which did not come back in the two later runs (logging now names the element if they do). | PASS (timeouts UNVERIFIED) |

**Totals for this revision:**
- Regression: **41/41**.
- Phase 1 checks: **9/9**.
- Phase 2 checks (`tools/phase2-checks.js`): **9/9**.
- User simulation (two runs): **0 findings**.

## Remaining limitations

- **Search-limit rule:** it compares the limit with the neighborhood's *usual* search time. A driver with a 10-min limit won't be told to circle where spots usually take 12 min, even though a shorter try might sometimes work. That is deliberate (a hard limit), but it means fewer street recommendations in busy areas.
- **Garage data:** opening hours, real-time spaces and confirmed prices are still not in the data. Only 25 garages have a published "from" rate.
- **Search times:** still team assumptions, not field measurements.
- **Farther out:** stays unavailable in Midtown and St. George, because of the city records rather than the app. Most Midtown blocks have a restriction on part of the curb.
- **Carried over from Phase 1:**
  - neighborhood attribution (Barclays uses Park Slope's estimate)
  - coverage tiers
  - timer behavior on real devices
  - daylight-saving edge case

## Deployment readiness

1. Internal testing: **yes**.
2. Supervised stationary prototype testing: **yes**.
3. Controlled field validation: **no**. Device timer testing and coverage tiers come first.
4. Public real-world use: **no**.

The recoverable version is `main` at 9bdab2f (live).

## Next phase (Phase 3, after review)

1. The before-departure and near-arrival flows, including the question "how much time will you have to park and walk after you reach the area?" (§22).
2. Future trips and time handling (§23).
3. Simplifying the answer screen (§24).
4. Map labels (§25).
5. Number formatting (§26).
6. Street-cleaning alerts (§27).
7. Trip history transparency (§28).
8. The desktop layout (§29).
