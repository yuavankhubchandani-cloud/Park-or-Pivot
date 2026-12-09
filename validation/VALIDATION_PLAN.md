# Park or Pivot: validation plan (Phase 4)

There are two stages: a stationary session first, then a controlled field test. Neither has been run yet. This plan, the scoresheet and `tools/analyze-field.js` are the tools for running them.

Ground rules for both stages (brief §30, §32, §34):

- **Nobody uses the app while driving.** In the field, a passenger works the phone, or the driver uses it only before leaving or while safely stopped.
- **Testers make their own legal parking decisions.** They read the posted signs, not the app.
- **Collect only what's needed.** No names in the data files. Use a tester code (T01, T02, …). Trip logs stay on the tester's phone until they choose to send the exported file.
- **Claim only what we measure.** Results are reported as measured numbers with counts. Nothing is generalized from a handful of trips.

## Stage 1: Stationary session (about 20 min per tester)

**Setup:**
- 5–8 testers who drive in NYC at least sometimes, each on their own phone.
- Open the live app.
- Clear the tester's data first (Settings > Delete all data) so every session starts the same.
- A facilitator reads each task aloud, then only observes. Hints count as "with help".
- Record answers in `stationary-scoresheet.csv`.

Each task maps to one item in brief §34. Score each one **2** (correct without help), **1** (correct with help or partly right) or **0** (wrong or gave up).

| # | Task (read aloud) | What to ask | Counts as correct when the tester… |
|---|---|---|---|
| 1 | "You're going to the Met, 1000 Fifth Avenue. You're staying 2 hours and need to be there in 30 minutes. Plan it." | — | Finds and confirms the right address, and picks 2 hrs and 30 min, without help. |
| 2 | (on the answer) | "What is the app telling you to do?" | Names the recommended option in their own words. |
| 3 | | "Why that and not the other two?" | Gives the reason the card gives (cost, time to spare, walk or search limit). |
| 4 | | "How much will you pay, and is that exact?" | States the amount *and* that it's an estimate, or where the price comes from. |
| 5 | | "Is anything here uncertain or not checked?" | Names at least one: open space not guaranteed, price or hours not confirmed, search time estimated. |
| 6 | Change the deadline until the street (circling) is recommended, or use Barclays Center, 2 hrs, 30 min. That gave "Keep circling" on a weekday afternoon in our tests; answers change with the time of day. | "If you circle, when do you stop?" | Gives the stop minute or clock time shown. |
| 7 | | "And then what do you do?" | Names the backup (the garage or farther out) and how to get there. |
| 8 | | "Will you be on time, and by how much?" | Gives the minutes to spare *and* says it's an estimate or depends on finding a space. |
| 9 | Set the walk limit to 5 min in Settings, or change the deadline to 15 min. | "What changed, and why?" | Notices the change and gives a reason consistent with the card. |

After the tasks, ask:
- "How easy was that?" (1–5)
- "Would you use this before a real trip?" (yes / maybe / no)
- "What confused you?" (write their exact words)

**Stage 1 targets (the team's own bar, not industry standards):**
- At least 80% of testers score 2 on tasks 2, 6 and 7. The core promise is "know when to stop and where to go next".
- No tester believes the app guarantees a space or an on-time arrival (task 5 or 8 scored 0 because of that).

If a target is missed, fix the wording that confused people, then run Stage 1 again before Stage 2.

## Stage 2: Controlled field test (2 weeks)

**Who:**
- Stage 1 testers who agree to continue.
- Ideally 5 or more, each making 3 or more real trips into the covered neighborhoods.

**On each trip:**
1. Before leaving, or while safely stopped, plan the trip. Use "Still on my way" if you're not there yet.
2. On arrival, stop somewhere safe and tap "I've arrived: check again".
3. If the app says to circle, the **passenger** starts the search timer. If there's no passenger, don't use the timer; note the search time afterwards.
4. Park legally by the posted signs, whatever the app said.
5. Once parked, open Trips and fill in "What actually happened?":
   - where you parked
   - whether you followed the recommendation
   - what you paid
   - minutes searching and walking
   - on time or not
   - whether you'd use it again
6. At the end, each tester downloads their trip log (Settings > Download my trip log), renames it to their tester code (for example `T03.json`) and sends it to the team.

**Analysis:**
1. Put the files in `validation/logs/`. That folder is gitignored, so testers' trips never go into the repository.
2. Run:

```bash
node tools/analyze-field.js validation/logs
```

It reports:
- how often testers followed the recommendation and parked where it said
- on-time rate and would-use-again rate
- actual minus predicted search time, walk and payment, compared only where the tester did what the app said
- how often a street search ran past the app's limit

**What Stage 2 can and can't show:**
- **It can show:** whether predictions are close to what testers experienced, and whether testers follow and value the advice.
- **It can't show:** citywide time or money savings, effects on congestion, or that the app beats testers' normal behavior. That needs a comparison group (the same testers' trips without the app), which this plan doesn't include. The brief says not to claim these until they're measured.

## Before running either stage

- Each tester agrees to the ground rules above. Get it in writing if the course requires it.
- Check the live app is the version that was tested. The Phase 4 report gives the commit.
