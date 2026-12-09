# Phase 1 audit corrections report

- **Branch:** `phase1-audit-fixes`, from `main` at cfef14a (the audited deployment).
- **Checkpoint:** tag `checkpoint-pre-audit-fixes` → cfef14a. `git checkout checkpoint-pre-audit-fixes` restores the audited version.
- **Status:** committed on the branch. **Not merged, not deployed.** The live site is still cfef14a.
- **Test date:** 2026-12-09.
- **Where tests ran:**
  - Headless Chromium against the local branch.
  - The real data services: NYC sign tiles, OpenStreetMap walking routes, NYC GeoSearch and Photon.
  - Clocks fixed to the audit's times.
- **Not tested:** the deployed site. It can only be re-audited after deployment.

## 1. Underlying causes

| Audit issue | Root cause found in the code |
|---|---|
| **P0, Met garage recommended on a weekday afternoon** | The app had **no garage hours or public-access data at all**. Garages come from NYC DCWP license records (location and capacity only) and from SpotHero listings (location and "from" price). Every garage within the walk limit was treated as usable at any hour. The 1000 5th Ave LAZ garage (the Met's) was therefore eligible on Wednesday at 3 pm. It was used as the answer, as the backup and as the timer's destination. |
| **P1, 200 Central Park West timing** | The garage time was `4 min + walk`. **It left out the drive from the destination block to the garage entrance.** Walking used the router's own speed, about 5 km/h, which is faster than Google's estimate. The reserve was 2 min. The assumed starting point was never stated. |
| **P1, Empire State Building price window** | The displayed garage window started at the deadline (`trip.by`), not at the car's entry. The price was looked up for the stay length ("2 hr"), ignoring the walks to and from the garage. |
| **38 W 43rd St price** | The $55 was the neighborhood's 9-hour rate scaled from the $33 "from" price. That is a model, but the wording ("listed from $33, about $55 for all day (estimate)") didn't make clear the gap from a real quote. |
| **Barclays Center search** | **External change confirmed.** NYC GeoSearch now returns 8 alias names for the same arena point ("BARCLAY'S CENTER", "BARCLAYS CENTER NETS ARENA", "ATLANTIC YARDS/BARCLAYS CENTER"…). None of them has a street address. Photon adds several stops and platforms of the Atlantic Av–Barclays Ctr station. The app only merged results whose names matched exactly at the same point. |
| **Map "block by block, right now"** | The wording was a leftover. The colors are modeled from sign rules and typical search times. Nothing is live. |
| **One "Found a spot" changed the Met plan** | Logged searches were blended with the neighborhood estimate from the first one, at weight 5:1. One 1-minute search cut a 14-min estimate to 12, which could flip a close recommendation. |

## 2. Corrections

**Garage eligibility (one function used everywhere).** `garageAccess(g, entry, pickup)` checks every 5 minutes, plus the pick-up minute itself. It works in New York time, so it handles DST and stays across midnight. Each garage gets one of three results:
- **closed:** some minute is outside public access. The garage is excluded.
- **open:** every minute is verified open.
- **unverified:** anything else.

The check covers:
- **Main answer and comparison table:** entry is "now + drive to the garage"; pick-up is entry + 5 min to park + walk + the stay + the walk back.
- **Backup for circling:** checked again at **entry after the full search limit**. If the garage would be closed by then, the app uses another open garage, or parking farther out, or no backup, and recalculates the limit.
- **Garage list and directions:** closed garages are listed under "Left out, closed to the public when you'd park", with the reason and the source link. **They get no directions link.**
- **Map pin:** only the chosen, eligible garage is pinned.
- **Search timer:** when time runs out, the backup garage is checked again for the moment you'd drive in. If it's closed, the timer says so, tells you not to drive there, and the button becomes "Plan again".
- **"I've arrived: check again":** it re-runs the same engine.

**Verified hours data.**
- **Garages covered:** the Met's garage only. I verified it on metmuseum.org/plan-your-visit on Dec 9, 2026.
- **The source says, quoted:** "Parking is only available on weekday evenings and weekends."
- **What I encoded:**
  - Weekdays before 6 pm: closed.
  - Weekday evenings and weekends: public, but exact hours unverified.
- **What the official page does not say:**
  - The hour "evening" starts. The 6 pm comes from the independent audit, and the source note says so.
  - Holiday hours. These aren't modeled.
- **The rule isn't a blacklist.** The same garage is eligible on Saturday and at 7:30 pm on a weekday (Tests B).

**Every other garage has unknown hours.** Such a garage can still be shown, but never as a confident option:
- **Arrival:** "On time if open (N min to spare)" / "…only if the garage is open to the public and has space: its hours aren't verified".
- **As a backup:** the circling plan says "(garage hours unverified)".
- **"As soon as possible":** says "ASAP, if open".

**Timing.**
- **Garage time:**
  - The time is now drive to the entrance + **5 min to enter and park** + walk.
  - Drive assumption: 2 min plus about 12 km/h over the routed distance.
- **Farther-out blocks:** now include the drive to them.
- **Walking:**
  - Walking time is the larger of the router's time and the routed distance at 72 m/min (4.3 km/h).
  - When routing fails, it's a straight line × 1.3 at the same pace, labeled "(estimate)".
- **Uncertainty reserve:** 3 min, up from 2.
- **Search cutoff:** `limit = time available − complete backup time (drive + park + walk) − 3`. It never goes below 0 and never exceeds the driver's search limit.
- **"How we timed it" line:** every answer has one. It shows each part, the total, the minutes available, and the minutes to spare or short. It says the start point is assumed to be the destination block, that your location isn't used, and that drive and park times are assumptions, not live traffic.
- **When no option leaves the 3-min reserve:** the badge changes from "Recommended" to **"Best chance, no margin"**. The text starts "No option reliably gets you there by …".
- **Choosing a garage:**
  - "Now" picks the fastest garage. Before, it picked the cheapest, even when it was slower.
  - With a deadline, an on-time garage beats a late one, then the cheapest wins.

**Price window and price.**
- **The window runs from the car's estimated entry to pick-up.** Example: "in the garage about 3:07pm to 5:20pm if you go now". A backup garage's window starts after the search limit.
- **Price is computed for the minutes the car is in the garage.** That includes both walks and parking, interpolated between the neighborhood's 1, 2, 4 and 9-hour rates. Past 9 hours it is the day rate, charged per 24 hours.
- **Wording:**
  - "starting ("from") price $33 on SpotHero for this garage, checked Dec 6, 2026: the lowest advertised rate, not your cost".
  - "about $X for your 9 hr 20 min in the garage (estimate, not a quote)… booked or drive-up prices for your times can be well above or below it".
- **Unlisted garages:** they say "no published price for this garage; estimated from this neighborhood's typical rate…, not this garage's own price".
- **No live rates.** None were added or invented.

**Search.**
- **Merging:** results naming the same place within 150 m are merged (one name containing the other), keeping the one with a street address. All stops of one station become one result.
- **Kept separate:** different places stay separate and are labeled by type ("Arena / stadium · 620 Atlantic Avenue, Brooklyn, 11217" and "Station · 139 Flatbush Avenue").
- **Confirming the destination:** the trip screen already shows the full chosen address before any plan is made. That is unchanged and tested.

**Map and wording.**
- **Map intro:** "…our estimate of how hard parking usually is at this time of day… They are not live: we can't see open spaces."
- **Map legend and neighborhood card:** both now say the colors are an estimate, not live.
- **Trip screen and pivot card:** they say "at this time of day (typical estimate, not live)" instead of "right now".

**Trip history.**
- **When your searches count:** only after **3** of them for the same neighborhood and time of day.
- **How much they count:** the neighborhood estimate counts as 10 searches, and yours can move it by at most 30%.
- **Excluded:** sample or test entries.
- **Where it's written down:** the code (`learnedObs`/`blendSearch`) and this report.
- **Settings:** the existing controls remain: "Reset learned times", "Delete all data", "Download my trip log".
- **Tests:** unit tests set their own history. The browser re-tests start with cleared local storage.

## 3. Files changed

- `index.html`:
  - Engine: `garageAccess`, `GARAGE_HOURS`, `driveOf`, `areaRate`/`garagePrice`, `calc`, `learnedObs`/`blendSearch`.
  - Answer: `arrival`, `timingTxt`, garage list, price text, the tight badge.
  - Timer: `liveGarageClosed`.
  - Search: `consolidate`, type labels.
  - Map and trip wording.
- `tools/unit-checks.js`: 26 new deterministic checks. Three old ones were updated to the new rules.
- `tools/audit-fixes-checks.js` (new): Tests A–H in a real browser. Results are in `tools/audit-fixes-results.txt`.
- `tools/regression.js`, `tools/phase2-checks.js`, `tools/phase3-checks.js`, `tools/simulate-users.js`: expectations updated where the rule changed on purpose:
  - The backup's time now includes the drive.
  - The reserve is now 3 min.
  - One search no longer moves the estimate.
  - Price text moved to the third line of the garage item.

## 4. Automated results (all on this branch)

| Suite | Result |
|---|---|
| `unit-checks.js` (deterministic, no network) | **47/47** |
| `regression.js` | **41/41** |
| `phase1-checks.js` | **9/9** |
| `phase2-checks.js` | **9/9** |
| `phase3-checks.js` | **15/15** |
| `phase4-checks.js` | **19/19** |
| `audit-fixes-checks.js` (Tests A–H) | **34/34** |
| `simulate-users.js` (30 simulated users) | **0 findings** |

**New deterministic checks: street rules.** All use synthetic signs and fixed clocks:
- Street cleaning starting mid-stay.
- A suspended cleaning day.
- A missing cleaning calendar (assumed in force).
- A 2-hr meter (90 min legal, 150 min not).
- A stay crossing midnight into a ban.
- A Wednesday-only rule.
- North and south sides checked separately.
- A meter that becomes no-parking at 7 pm.

**New deterministic checks: garages.** Each is listed by test name:
- Met garage on weekday 2 pm: excluded, also as a backup.
- Met garage on Saturday and at 7 pm on a weekday: eligible, but unverified.
- A garage closing before pick-up: excluded.
- A garage closed at entry: excluded.
- Unknown hours: only "if open".
- Garage time is made of drive + park + walk.
- The 200 CPW-type case: 16 min needed with 15 available, so late.
- Window starting at entry and ending at pick-up.
- The backup's window starting after the limit.
- Price interpolation, day rate and two days.
- Overnight Fri→Sat allowed, Thu→Fri excluded.
- A garage that closes during the search is replaced as the backup.
- Zero search allowance: no street try.
- Timer catches a now-closed garage.
- Barclays merging.

**What these don't show:**
- Unit tests check the logic on inputs whose answers are known. They don't show that the city's sign records are correct everywhere.
- They don't show that any space is open.
- Street legality is **not** verified citywide by these tests.

## 5. Browser re-tests (local branch, real data services, fixed clocks)

| Test | Result | What was seen |
|---|---|---|
| **A** Met, Wed Dec 9 3 pm, 2 hr, Now / 15 min | **PASS** | 1000 5th Ave is listed as "Left out, closed to the public when you'd park… (public parking only on weekday evenings and weekends; source: metmuseum.org/plan-your-visit, checked Dec 9, 2026)". Answer: 1025 5th Ave, 10 min, "only if the garage is open… hours aren't verified". The timer (15-min case, limit 2 min) ran past its limit and said "Head to the garage · 1025 5th Ave", not the Met. No directions link to the Met garage. |
| **B** Met, Sat 3 pm and weekday 7:30 pm | **PASS** | The Met garage is eligible, marked hours-unverified. On Saturday it is the answer: 9 min, "About 6 min to spare, only if the garage is open… hours aren't verified". |
| **C** 200 CPW, 4 hr, 15 min | **PASS** | Garage at 225 Central Park W: 4 min drive + 5 min park + 5-min walk = 14 min of 15, so "Tight (1 min to spare)". The card now shows "Best chance, no margin". Street and farther-out options: expected late. No search timer: limit 0. The start-point assumption is stated. |
| **D** Empire State, 2 hr, 1 hr+, 3:03 pm | **PASS** | Garage at 35 W 33rd St: "in the garage about 3:07pm to 5:20pm if you go now". Entry is 3:07 (now + 4 min drive), not 4:03. |
| **E** Barclays, 2 hr, 15 / 30 min | **PASS** | Search shows 2 results: "Barclays Center · Arena / stadium · 620 Atlantic Avenue, Brooklyn, 11217" and the station. 15 min: garage at 470 Dean St, 10 min. 30 min: circle with a 6-min limit, backup farther out at 21 min (6 + 21 + 3 ≤ 30). |
| **F** FiDi Pine/Cedar, 9 hr | **PASS** | 3 blocks offered, all legal end to end. 33 left out for bans, 4 for time limits, 70 for partial-curb restrictions, 2 for unreadable signs. Conservative handling is intact. |
| **G** history and map | **PASS** | After one 1-minute "found", the estimate stays 12 → 12 and the recommendation is unchanged. The map says "not live". |
| **H** general | **PASS** | Boston rejected. "Aviation Road" isn't auto-picked. Bushwick 5-min walk is respected. Opening directions keeps the trip "Planned". The timer survives a refresh. A cancel is not counted as parked. No double-parking or loading-zone advice. No page errors. |

## 6. Issue table

| Issue | Previous behavior | Corrected behavior | Test evidence | Status |
|---|---|---|---|---|
| P0 garage hours / eligibility | No hours data. Met garage recommended Wed 3 pm, also as backup and timer target | Access checked from entry to pick-up for the answer, backup (at the stop time) and timer. Closed garages are excluded and get no directions. Unknown hours are "if open" only | Unit (10 garage checks), Tests A, B | **PARTIAL** |
| P1 garage travel time and buffers | Garage = 4 + walk. No drive. 2-min reserve. Start point unstated | Drive + 5 min park + walk at a slower pace. 3-min reserve. Cutoff = available − whole backup − 3. Start point stated. "Best chance, no margin" when tight | Unit, Test C, regression timer checks (576 synthetic + 30 real) | **PARTIAL** |
| P1 price window vs entry | Window started at the deadline. Price for the stay only | Window runs from entry (now + drive) to pick-up. Backup window starts after the limit. Price covers the whole time in the garage | Unit, Test D | **PASS** |
| Price accuracy / transparency | "listed from $33, about $55 for all day (estimate)" | Starting price named as the lowest advertised rate, with its date. The estimate is for the exact time in the garage, labeled "not a quote", and says real prices can be well above or below it | Test D detail, phase2 | **PARTIAL** |
| Barclays search results | 7 similar results, some without an address | One arena result with its address and type. One station result | Unit (consolidate), Test E, phase1 | **PASS** |
| Map language | "block by block, right now" | "our estimate… not live: we can't see open spaces". Legend and card match | Test G | **PASS** |
| Trip history influence | One search moved the estimate (weight 5:1) | No effect until 3 searches. Weight 10:n, capped at ±30%. Samples excluded | Unit (3 checks), Test G, phase3 | **PASS** |
| Restriction tests (§9) | Few deterministic cases | 8 new deterministic street-rule checks | Unit | **PASS** for the logic; **UNVERIFIED** citywide |
| Garage/time tests (§10) | None | 16 new deterministic checks covering every case listed in the brief | Unit | **PASS** |
| Mobile timer / failure handling (§11) | Timestamp-based timer. Refresh OK on desktop | Unchanged, plus the expiry re-check of the backup garage. Refresh and cancel re-tested | Test H (desktop Chromium only) | **UNVERIFIED** on real phones |

**Why some items are PARTIAL rather than PASS:**
- **P0:** verified hours exist for one garage. All other garages show as "hours not verified". The app is honest about it, but it can't yet confirm that any garage is open.
- **P1:** drive time is an assumption, not routing. There is no free, keyless driving-route service that I could rely on. Garage entry time is also an assumption.
- **Price:** there is still no real quote data.

## 7. Remaining limitations and unverified items

- **Garage hours:**
  - Only the Met garage has published-source hours.
  - The 6 pm weekday start is from the audit, not the Met's page.
  - Holidays aren't modeled.
  - About 1,750 licensed garages have no hours data. Residential or monthly-only garages (for example the co-op garages along Fifth Avenue) may not take the public at all, and the app can't tell.
- **Drive times:**
  - Modeled (2 min + 12 km/h), not routed.
  - No traffic, one-way detours or garage queues.
  - Valet garages can take longer than 5 min.
- **Walking:** OSRM/Valhalla routes at a deliberately slower pace. Not Google's routing.
- **Start point:** assumed to be the destination block. The user's location isn't used.
- **Prices:**
  - SpotHero starting prices from Dec 6, 2026 and neighborhood tiers.
  - No time-of-day rates, early-bird or event rates, or taxes.
- **Real devices:**
  - Background, locked-screen and navigation-app switching are not tested on real phones.
  - Notifications are not claimed to be dependable.
- **Live deployment:** not re-tested until it is deployed.

## 8. Deployment

- **Not deployed.** The branch is ready for review.
- **To deploy:** merge `phase1-audit-fixes` into `main` and push. GitHub Pages serves `main`.
- **Rollback:** tag `checkpoint-pre-audit-fixes`.

## 9. External data or dependencies still needed

- **Garage public-access hours for the main Manhattan and Brooklyn garages.** These come from operator pages (LAZ, SP+, Icon, Impark…), entered one at a time with source and date, or from a licensed feed.
- **A driving-route service** (for example a keyed Google, Mapbox or HERE directions API) for drive-to-garage times and traffic.
- **A garage pricing and availability API** (for example SpotHero or ParkWhiz partner access) for real quotes, if the product moves past estimates.
- **Real-phone testing:** iOS Safari and Android Chrome, locked and backgrounded.
