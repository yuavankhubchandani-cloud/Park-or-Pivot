# Phase 3 report: real-world experience

- **Branch:** `phase3-experience`, starting from `main` at f0b9f4b (Phase 2, live).
- **Status:** not merged and not deployed.
- **Test date:** 2026-12-08.
- **Where tests ran:**
  - Headless Chromium against the local branch.
  - Fixed clocks: Mon 2026-12-07 2pm NYC, Tue 6:30am NYC, and both 2026–27 daylight-saving nights.
  - Live OpenStreetMap routing.

## Implementation summary

| Change | Brief section | Where |
|---|---|---|
| **"Where are you now?"** Near the area, or still on the way. On the way asks for the drive time (10, 20, 30, 45 or 60 min). Appointment choices shorter than the drive are hidden, and the trip screen says "leaving about N min to park and walk". The answer is worked out for the moment you reach the area: rules, street cleaning and the time left to park. | §22 | trip screen, `leadLeft`, `windowOf`, `calc` |
| **"I've arrived: check again."** A plan made ahead has no timer, only this button. It recalculates with the time actually left, against the same deadline. | §22 | answer, `#arrivedBtn` |
| **Time handling.** The stay check re-reads New York wall time at every real hour boundary, so a 7am rule is hit at 7am on both clock-change nights. Before, it counted hours from the start, which is off by one hour across a change. Overnight stays pick up next-day street cleaning and suspension days. | §23 | `blockStay`, `nycHour` |
| **Simpler answer screen.** The recommendation, its blocks and garages come first. Compare, the map and "Why stop after N min" (the pivot chart) sit below, or beside on a wide screen. The extra details are folded away. | §24 | answer layout |
| **Map marks.** The recommended blocks are numbered in driving order, and the garage shows as "P", with matching legend entries. | §25 | `heatHTML`, `drawHeat` |
| **Number formatting.** Checked across 64 answers: minutes, dollars and percentages are rounded, with no raw decimals, NaN or undefined. | §26 | `tools/phase3-checks.js` |
| **Street-cleaning alerts.** When the street wins and cleaning applies today or affects the stay, the card warns about it. Each named block says when its next restriction starts within 24 hours after the stay ("then street cleaning Tue 8am: move by then if you stay longer"). | §27 | `aspAlert`, `blockLine` |
| **Trip history.** Each trip says what happened: "Planned (not confirmed)", "Parked on the street (you confirmed)", or "Cancelled the search after X". The savings tiles say "Modeled …", with a "How this is calculated" note. A logged search only counts when it's near its area, and moves the estimate gradually (weight 5) instead of halfway at once. | §28 | `outcomeTxt`, `endLive`, Trips |
| **Desktop layout.** From 1000 px the answer uses two columns, with a sticky side column and a 1100 px maximum width. Phones keep one column with the recommendation first. | §29 | CSS |

## Testing results

| Issue | Test scenario | Previous behavior | Updated behavior | Result |
|---|---|---|---|---|
| Planning before leaving | On the way, 20-min drive, 45-min appointment | Assumed you were already there | Shows 25 min to park and walk; rules checked from arrival; no timer | PASS |
| Only feasible appointments offered | On the way, 30-min drive | Every time offered | Only times after the drive are offered | PASS |
| Arrived re-check | Same trip, 18 min later | — | Same 2:45pm deadline; recalculated for the 27 min left | PASS |
| Daylight saving | 7am Sunday rule on 2026-11-01 and 2027-03-14 | Off by one hour across the change | Hit at 7am New York time on both nights | PASS |
| Overnight street cleaning | Monday-evening stay into Tuesday cleaning; also a suspension day | — | Caught, and lifted on the suspension day | PASS |
| Numbers | 64 answers, Tue 6:30am | Not checked | All rounded; no raw values | PASS |
| Map marks | Answers with blocks or a garage | No marks | Numbered blocks or "P", with legend entries | PASS |
| Street-cleaning alerts | Tue 6:30am, areas with cleaning | No warning | Alert and next-restriction notes where they apply | PASS |
| Cancelled search | Start the timer, then cancel | Not recorded clearly | "Cancelled the search after X" | PASS |
| Modeled savings | Trips tab | Unlabeled totals | "Modeled …" plus a "How this is calculated" note | PASS |
| One extreme search | Log one 40-min search | Estimate moved about halfway | Moves about a sixth of the gap | PASS |
| Desktop | 1280 px | One stretched column | Two columns, no overflow | PASS |
| Small phones | 320 and 390 px | — | One column, recommendation first, no overflow | PASS |
| Earlier phases still intact | `regression.js`, `phase1-checks.js`, `phase2-checks.js` | — | 41/41, 9/9, 9/9 | PASS |
| Random users | `tools/simulate-users.js 30` | — | The first run flagged 11 items. 10 were the simulator still expecting the old "Found a spot" text, and it was updated. 1 was a timer that didn't start because the time to circle had run out between the answer and the tap. The app shows "No time left to circle" for that, which is the intended behavior. After the fix: **0 findings**. | PASS |

**Totals for this revision:**
- Regression: **41/41**.
- Phase 1 checks: **9/9**.
- Phase 2 checks: **9/9**.
- Phase 3 checks (`tools/phase3-checks.js`): **15/15**.
- User simulation: **0 findings**.

## Remaining limitations

- **Planning ahead covers a drive of up to 60 min only.** Planning a trip for another day isn't built.
- **The drive time is the user's own guess.** No traffic data is used.
- **The map legend covers part of the 260 px phone map.**
- **Untested on real devices:** the timer, notifications and screen wake lock.
- **Carried over from earlier phases:**
  - neighborhood attribution (Barclays uses Park Slope's estimate)
  - no coverage tiers
  - garage hours and spaces unknown
  - search times are assumptions

## Deployment readiness

1. Internal testing: **yes**.
2. Supervised stationary prototype testing: **yes**.
3. Controlled field validation: **not yet**. It needs Phase 4 and device timer testing first.
4. Public real-world use: **no**.

The recoverable version is `main` at f0b9f4b (live).

## Next phase (Phase 4, after review)

Validation: field checks against real searches, device testing of the timer, and coverage tiers.
