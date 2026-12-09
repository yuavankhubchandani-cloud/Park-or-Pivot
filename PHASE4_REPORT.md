# Phase 4 report: product validation

- **Branch:** `phase4-validation`, starting from `main` at 0f28877 (Phase 3, live).
- **Status:** not merged and not deployed.
- **Test date:** 2026-12-09.
- **Where tests ran:**
  - Headless Chromium against the local branch.
  - Fixed clocks.
  - Live OpenStreetMap routing, except where a test switches it off on purpose.

**What Phase 4 is, and what this report can't show:**
- The brief asks for controlled human testing (§34). That needs real people, so I could not run it.
- What this phase delivers:
  - The tools to run that testing: a test plan, a scoresheet, in-app outcome logging, export and an analysis script.
  - The safety, resilience and privacy review the brief applies to every phase (§30–32).
  - Deterministic engine tests (§36).
- No human results exist yet. Every human-validation item below is **UNVERIFIED**.

## Implementation summary

| Change | Why (brief section, finding) | Where |
|---|---|---|
| **"What actually happened?"** After a trip, Trips asks (optionally): where you parked, whether you followed the advice, on time, would use again, what you paid, minutes searching and walking. The measured search time is pre-filled. Skip asks nothing more. | §34 field validation: actual search time, payment, walk, accuracy, followed, would use again | Trips, `fieldCard` |
| **Each plan records the recommendation and the model's predictions** (search, walk, payment, try-limit). A timer result keeps them. This lets reported outcomes be compared with what the app said. | §34 recommendation accuracy | `answer`, `endLive` |
| **Download my trip log** (Settings): a JSON file made on the device, with real trips only (no samples). Nothing is uploaded. | §34 (collect field data), §32 (no unnecessary sharing) | Settings |
| **Delete all data** (Settings), after a confirmation. A **Your data** note says what's stored and what each outside service receives. | §32 controls for clearing stored information | Settings |
| **Location privacy fixes:** (1) address search was sent the user's exact GPS position; it now gets it rounded to about 1 km. (2) On the Map tab, "Show parking near me" outside NYC sent the exact position to Google Maps and showed parking there. It now says the app covers NYC only and sends nothing. | §32 don't share precise location; §2 NYC only | address search, Map |
| **A search reopened long after its limit** (limit + 30 min) asks "Are you still searching?" before showing any advice. "No" ends it, and it's not counted as parked. | §31 confirm before resuming outdated recommendations | timer |
| **Timer safety note:** don't tap or read it while driving (a passenger, or pull over). It counts from when you started, so it survives a refresh or app switch. Background alerts aren't guaranteed on every phone. | §30 | timer |
| **Failed downloads are retried.** Before, a failed sign, garage or street-cleaning download was cached for the whole session, so "Try again" could never recover, even after the connection came back. Now failures aren't cached, "Try again" really retries, and the trip reloads when the connection returns. | §31 interrupted connectivity, recovery states | data loaders, `prepareTrip` |
| **No partial sign data:** if any map tile near the destination fails, the street data counts as not loaded. Before, the blocks from that tile were silently dropped. | §31, §37 no misleading use of unavailable data | `loadNear` |
| **Offline and missing-data messages:** offline, the app says "You're offline… Nothing is guessed" instead of "No option fits your 15-min walk". When garage records fail to load it says so, instead of "No garage we can locate is near this address". | §31 clear error states; no fabricated information | `answer`, `calc` |
| **Validation plan, scoresheet and analysis script** (details below) | §34 | `validation/`, `tools/analyze-field.js` |

## Validation tools

- **`validation/VALIDATION_PLAN.md`**
  - **Stage 1, stationary:** 9 read-aloud tasks, one for each item in §34. Each is scored 0, 1 or 2, then three exit questions. The team's own targets: at least 80% of testers score 2 on "what to do", "when to stop" and "what next", and nobody believes the app guarantees a space or an on-time arrival.
  - **Stage 2, controlled field test:** a passenger works the phone, testers park by the posted signs, then record the outcome and export their log.
  - The plan also says what Stage 2 **can't** show: no claims of savings, congestion effects, or beating normal behavior without a comparison group.
- **`validation/stationary-scoresheet.csv`:** the template to score Stage 1 testers.
- **`tools/analyze-field.js`** reads the exported logs and reports, with counts:
  - how often testers followed the advice and parked where it said
  - on-time rate and would-use-again rate
  - actual minus predicted search, walk and payment, compared only where the tester did what the app said
  - how often a search ran past the limit
- `validation/logs/` is gitignored, so testers' trips stay out of the repository.

## Testing results

### Unit and integration (software)

| Issue | Test scenario | Previous behavior | Updated behavior | Result |
|---|---|---|---|---|
| Outcomes can be recorded | Plan a UWS trip, fill in the card | No way to record what happened | Saved with the recommendation and predictions; typed numbers survive later taps | PASS |
| Skip | Plan, skip | — | Recorded as skipped; not asked again | PASS |
| Timer result keeps the plan | Start the timer, find a spot after 7 min | The plan's details were replaced | Recommendation kept; "7" pre-filled | PASS |
| Export | Download the trip log | — | Local JSON; real trips only; outcomes and searches included; no network request | PASS |
| Delete all | Confirm, then cancel | Only trips and learned times could be cleared, separately | Confirm removes all `pop_` data; cancel keeps everything | PASS |
| Refresh mid-search | Reload 3 min into a search | (Phase 1) | Timer reads 3:01 | PASS |
| Stale search | Reopen 45 min past the limit | Resumed silently with old advice | Asks first; Yes resumes, No ends it as not parked | PASS |
| Timer safety note | Timer screen | Not shown | Driving and background-alert notes shown | PASS |
| Offline | Plan with the connection off, then reconnect and tap Try again | "No option fits your 15-min walk"; Try again didn't retry | "You're offline… Nothing is guessed"; Try again loads the answer | PASS |
| Sign records fail | Tile downloads blocked, then allowed | Failure cached for the session | Garage offered with "Street-sign records didn't load"; the next trip downloads them | PASS |
| Walking-route services down | OSRM and Valhalla blocked | (Phase 1) | Answer still given; walks marked as estimates | PASS |
| Location in address search | Type with a known position | Exact position sent | Rounded to 2 decimals (about 1 km) | PASS |
| Map near me, outside NYC | Boston position | Exact position sent to Google; parking shown there | NYC-only message; position not sent | PASS |
| Location denied | Permission refused | (Phase 1) | Clear message; neighborhood list works | PASS |
| Secrets | Scan of app and repository files | — | No API keys or tokens | PASS |
| Engine, controlled inputs (`tools/unit-checks.js`) | Hand-made blocks, garages and clocks; no network | No unit tests | 21/21 pass, covering: two signs on one face, a mid-stay restriction, a 1-hour limit, cost parts adding up, lowest total wins, search limit 0 and 5, 5-min walk limit, missing garages or garage records, missing sign records, outside coverage, no option at all, insufficient time, the cutoff fitting the time left (worked by hand: 15 + 7 + 3 + 2 = 27 of 30), no time to try and switch, ASAP, learned-search weighting, formatting | PASS |
| Earlier phases | `regression.js`, `phase1-checks.js`, `phase2-checks.js`, `phase3-checks.js` | — | 41/41, 9/9, 9/9, 15/15 | PASS |
| Random users | `tools/simulate-users.js 30` | — | 0 findings | PASS |
| Analysis script | A synthetic log (not committed) plus an invalid file | — | Invalid file skipped by name. Numbers checked by hand, e.g. walk differences +1 and +3 give a median of +2. | PASS |

### Human validation (brief §34)

| Issue | Test scenario | Previous behavior | Updated behavior | Result |
|---|---|---|---|---|
| Testers can enter the destination, understand the recommendation and why, prices, uncertainty, when to stop, the fallback and arrival buffers, and when another strategy is better | Stage 1 stationary session | — | Not yet run | UNVERIFIED |
| Actual search time, payment and walk vs. predictions; followed the advice; would use again | Stage 2 field test | — | Not yet run | UNVERIFIED |
| Improves decisions compared with normal behavior | Needs a comparison group | — | Not in this plan | UNVERIFIED |

### Device behavior (brief §30)

| Issue | Test scenario | Previous behavior | Updated behavior | Result |
|---|---|---|---|---|
| Timer with the browser minimized, the screen locked, or another navigation app open | Real phones (iOS Safari, Android Chrome) | — | Elapsed time is timestamp-based, so it is correct on return. Alerts while in the background are not tested, and the app says they aren't guaranteed. | UNVERIFIED |
| Losing the connection mid-search | Real phone | — | Simulated in the browser only (offline test above) | UNVERIFIED on devices |

**Totals for this revision:**
- Regression: **41/41**.
- Phase 1 checks: **9/9**.
- Phase 2 checks: **9/9**.
- Phase 3 checks: **15/15**.
- Phase 4 checks (`tools/phase4-checks.js`): **19/19**.
- Unit checks (`tools/unit-checks.js`): **21/21**.
- User simulation: **0 findings**.

## Remaining limitations

- **No human results yet.** Usefulness, comprehension and accuracy in the field are unmeasured. The app still shows only modeled savings, and the brief rules out claiming measured savings until Stage 2 data exists.
- **Field results will be self-reported** (paid, walked, searched), except the timed search. Small numbers of testers give early signals, not proof.
- **No comparison group:** the plan can't show the app beats normal behavior.
- **Device behavior untested:** background alerts, a locked screen, switching to a navigation app.
- **Your location as the destination:** if a user picks "Your location" as the destination, its exact point goes to the routing services, like any destination. That's needed to route the walk, and the Settings note says so.
- **Outside services:** the app relies on free public services (NYC GeoSearch, Photon, OSRM and Valhalla, Google Maps embeds) with no service agreement or published rate limits. There are no API keys and no ongoing costs today.
- **Carried over:**
  - search times are assumptions
  - garage hours, spaces and most prices are unknown
  - neighborhood attribution (Barclays uses Park Slope's estimate)
  - no coverage tiers
  - planning ahead is limited to a 60-min drive

## Deployment readiness

1. Internal testing: **yes**.
2. Supervised stationary prototype testing: **yes**. Stage 1 can start now.
3. Controlled field validation: **yes, with conditions**:
   - after Stage 1 targets are met
   - with a passenger operating the phone
   - with testers parking by the posted signs
   - only on the live version matching this report
4. Public real-world use: **no**. Not without Stage 2 results and device testing.

The recoverable version is `main` at 0f28877 (live).

## Next steps (after review)

1. Run Stage 1 with 5–8 testers. Fix any wording that confused them.
2. Test the timer on real iOS and Android phones: background, locked, and switching to a navigation app.
3. Run Stage 2 and analyze it with `tools/analyze-field.js`.
4. Only then consider the future improvements in §33, guided by what the results show.
