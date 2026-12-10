# Park or Pivot: final refinements before Monday (Dec 9, 2026)

Branch `final-refinements`. Rollback point: tag `checkpoint-pre-final-refinements` (98f20ea, the version now live).

## Changes
1. **Conditional garage fallback.** Garages whose known hours rule them out are still excluded (the Met garage, weekday daytime). Garages with unverified hours are always conditional:
   - Answer badge: "Recommended, if open".
   - Stop-searching callout: "stop searching. Confirm the garage at … is open to the public before you switch to it".
   - Comparison: "On time if open".
   - Timer, before expiry: the button reads "Garage, after you confirm access · <address>", with a note that its hours aren't verified.
   - Timer, at expiry: "Time's up. Stop searching. Confirm the garage at … is open to the public and has space before you switch to it". It never says a bare "Head to the garage" for an unverified garage.
   - Background notification: the same wording.
2. **Arrival vs. uncertainty.** The Arrival line now gives:
   - the raw estimate ("Est. at the door about 3:14pm");
   - the latest time once the reserve is allowed for ("as late as 3:17pm");
   - the deadline.

   When the reserve runs past the deadline, it says "this is not a dependable on-time arrival". The badge, the comparison ("Tight"), the new "Stop searching" figure and the circling cutoff all come from the same numbers.
3. **First-glance clarity.** The answer card has four figures:
   - Parked and at the door
   - You pay
   - Walk
   - **Stop searching** ("after 6 min · about 3:06pm" or "No search")

   The comparison is reordered to Street near door → Street farther out → Garage, with a one-line explanation.
4. **Prototype labeling.** The header reads "New York City · Prototype". The existing Verified/Estimates/Unknown line and the "not live" map wording are kept.
5. **Tests.**
   - New: `tools/final-checks.js` (31 checks).
   - `tools/phase2-checks.js` updated for the new column order.
   - `tools/simulate-users.js` now relaunches its browser if the browser crashes. It crashed around user 50 on both the old and new versions, so the crash is in the test environment, not the app.

## Targeted results (local, real city data, clock fixed to Wed Dec 9 3:00pm ET)

| Scenario | Observed | Result |
|---|---|---|
| Met, 2 hr, 15 min | 1000 5th Ave is excluded (closed to the public). Recommends 1025 5th Ave, labeled "Recommended, if open". At expiry the timer says "Stop searching. Confirm the garage at 1025 5th Ave is open…" | PASS |
| 200 CPW, 4 hr, 15 min | 4 min drive + 5 min park + 5 min walk = 14 min. Arrival 3:14pm, as late as 3:17pm; deadline 3:15pm, "not a dependable on-time arrival". Badge "Best chance, no margin"; comparison says "Tight"; Stop searching: No search (cutoff 0). | PASS |
| ESB, 2 hr, 1 hr+ | The garage window is 3:07pm to 5:20pm, starting at entry; its length is park + walk + 2 hr + walk back. | PASS |
| Barclays, 2 hr, 30 min | Search shows one arena result (620 Atlantic Ave) and the station as a separate result. The recommendation is Keep circling, stop after 6 min (about 3:06pm), with parking farther out as the backup. The cutoff is consistent. | PASS |
| Bushwick, 5-min walk | Every option is within 5 min; the garage (12 min) and farther-out blocks are correctly excluded. | PASS |
| FiDi, 9 hr | All 3 offered blocks are verified legal end to end. Left out: 33 with a no-parking rule, 4 with a time limit, 70 partial curbs, 2 with unreadable signs. | PASS |
| End to end (390 px phone and 1280 px desktop) | Search → plan → compare → directions links → timer → refresh (timer keeps counting) → "Found a spot" logged. No overflow, no page errors. | PASS |

Regression suites:
- unit: 47/47
- regression: 41/41
- phase 1: 9/9
- phase 2: 9/9
- phase 3: 15/15
- phase 4: 19/19
- audit A–H: 34/34
- final: 31/31
- user simulation: 2 × 45 users, 0 findings

## Known limitations
- Only the Met garage has verified hours. All others are "hours not verified", and holidays aren't modeled.
- Drive time (≈12 km/h + 2 min) and garage entry (5 min) are assumptions, not live traffic.
- Garage prices are SpotHero "from" rates or area estimates, not quotes.
- Search times are neighborhood estimates. The app cannot see open spaces.
- Timer alerts on locked or backgrounded real phones are UNVERIFIED.

## Suggested demo scenarios
1. **Barclays Center, 2 hr, 30 min.** Shows search clean-up, a Keep circling plan with a 6-min stop and the backup, the 3-way comparison, and the timer.
2. **200 Central Park West, 4 hr, 15 min.** Shows honest tight-deadline handling: 3:14pm estimate vs 3:15pm deadline, "Best chance, no margin".
3. **The Met, weekday afternoon, 2 hr, 15 min.** Shows the closed Met garage left out with its source, and the conditional "confirm access" fallback.
4. **Financial District, 9 hr.** Shows conservative restriction filtering.
