# Park or Pivot

A one-answer parking app for New York. Tell it where you're going, how long you'll stay and when you need to be there. It compares circling for street parking, taking a garage, or parking a little further out and walking, and tells you which one, plus how long to circle before giving up.

Built for Urban Real Estate Economics at NYU Schack (Build phase, December 2026).

## Run it

Open `index.html` in a browser, or visit the GitHub Pages link for this repo. Location and the embedded Google map need the page to be served over https (GitHub Pages does this).

## Using it

Type an address or pick a neighborhood, say how long you're staying and when you need to be there, and whether you're already near it or still on your way. If you're on your way, pick the drive time (10 to 60 min): the app checks the rules from when you'll arrive, only offers appointment times after the drive, and shows "I've arrived: check again" to recalculate once you're there. The answer screen shows:

- **A street-difficulty map.** Every block face from NYC's sign data drawn over Google Maps in green, yellow or red (an estimate from the neighborhood's search time and the block's meter, time limit and street type), gray where parking is banned right now.
- **One recommendation** with the time, what you pay and the walk. If street cleaning or another restriction starts soon after your stay, the card warns you and says when to move by.
- **When to pivot.** The minute to stop circling and why (it would cost more than the backup, or make you late), the chance you're parked by then (a simulation), when you need to be there, and a chart of circling cost against the backup.
- **Compare your options.** Street, garage and farther out side by side: time to parked, what you pay, walk, arrival status (estimated on time with minutes to spare, tight, on time only if you switch at the limit, uncertain, or expected late) and modeled total cost.

Start the search timer when you begin looking: it tells you when to stop and why, and logging "Found a spot" teaches it your real search times (each logged search moves the estimate gradually, not all at once; cancelling records a cancelled search, not a parked trip). On a wide screen the answer uses two columns: the recommendation on the left, the comparison, map and details on the right. The map marks the recommended blocks or garage. Don't use the timer while driving: a passenger taps it, or you pull over. It counts from when you started, so it survives a refresh or app switch, but background alerts aren't guaranteed on every phone. A search reopened long after its limit asks whether you're still searching before showing any advice. After a trip, Trips asks (optionally) what actually happened: where you parked, whether you followed the advice, what you paid, minutes searching and walking, on time or not, and whether you'd use it again. The **Trips** tab adds up modeled time saved, value saved and search driving avoided (minutes, miles, CO₂), explains how they're calculated, and labels each trip as planned, parked on the street (you confirmed) or cancelled, with an "Add sample trips (demo)" button labeled as sample data. The **Insights** tab links the app to our research question: modeled search driving with and without the app across 1,056 simulated trips, search time by neighborhood, the meter-vs-garage price gap, how much curb allows no parking at 6pm (from the sign data), and what it means for NYC policy. The **Map** tab shows the same difficulty colors for any neighborhood, with a switch to turn them off. The app follows your device's light or dark setting and never plays sound.

## The promise

Park or Pivot doesn't promise you a street spot. It promises you'll be parked on time at the lowest cost: it sends you to the blocks with the best odds, gives you a time limit, and has a garage ready the moment the street doesn't work out.

- **Any address.** Type an address such as "50 E 28th St" (looked up with NYC Planning's free GeoSearch service) or pick a neighborhood.
- **Hunt loop.** When circling is the answer, the app names up to three blocks within about 5 minutes' walk where parking is legal when you arrive, in driving order, with a one-tap Google Maps route.
- **Easy blocks.** When parking farther out is the answer, it names free blocks about the right walk away that stay legal for your whole stay.
- **No legal street nearby?** Then it won't tell you to circle: it switches to the garage or the walk-in option.

Street rules come from NYC DOT's public "Parking Regulation Locations and Signs" data (NYC Open Data `nfid-uabd`), turned into block-by-block rules by `tools/build-blocks.js` and stored in `data/tiles/`. Short stretches such as hydrants, bus stops and driveways aren't included, so the app always says to check the sign.

## How it decides

- **Street legality for the whole stay.** Every block face is checked minute by minute from now until you leave, against NYC DOT's sign records: no-parking periods, street cleaning (lifted only on NYC DOT's official suspension days, `data/asp.json`) and meter or time limits. A block that stops being legal before you leave is left out, with the reason. Rules are combined across all signs on a face, so a restriction anywhere counts against the whole face. Faces where part of the curb is a bus stop, no-standing zone, loading zone or permit space are never recommended, because the records don't say which part of the face the sign covers; the app says how many it left out and why. Faces with a sign we couldn't read are left out too. On the map, both show as "Not verified".
- **Real walking times.** Walks from each block and garage to your exact address are street routes from OpenStreetMap (OSRM, with Valhalla as a backup). If both are down, the app uses a straight line ×1.3 and labels it an estimate.
- **Only real options.** Street options need a verified legal block within your walking limit; garages need a real location (a SpotHero listing located by address, or an active NYC DCWP garage license, `data/garages.json`) within your walking limit. If nothing fits, the app says so. Addresses far from the 22 neighborhoods we've studied get no recommendation, only what the city's records show nearby.
- **Deadline.** Time = finding a spot (estimate) + the routed walk, or getting into the garage + the walk. If no option makes the deadline, the app says so and names the quickest, with no extra search time.
- **Lowest total wins** among dependable on-time options: what you pay (estimates), your time (default $25/hour) and a lateness penalty. An option with 2 minutes or less to spare only wins when nothing on time leaves more, and the card says so when a cheaper option lost for that reason. Ticket risk is not modeled: only blocks verified legal for the whole stay are offered. The search limit is the minute circling costs more than the backup, or the last minute you can stop, drive over to the backup (an estimate: 2 min plus a third of its walking time), park and still walk in on time with 2 minutes kept in reserve. If there's no time to try the street and still switch, the app recommends the backup outright. The deadline is fixed when you plan the trip ("15 min" at 2:00 means 2:15, however late you open the answer or start the timer). "Now" means the fastest arrival: the quickest option wins, and the street gets only as long as a spot would still beat going straight to the backup. The street answer says how long to try, a modeled chance band (low, moderate or fair; a model, not a measurement) and what the backup costs. Arrival is never stated as certain when it depends on finding a space. Each trip is one entry in Trips: the timer's result replaces the plan.
- **Your limits.** Settings hold the longest walk, how long you'll look for street parking (don't search, 5, 10, 15 or any number up to 45 min; default 10) and what your time is worth. The search limit is a hard limit: the street or farther-out blocks are never recommended where a spot usually takes longer, the try-time and timer never exceed it, and if nothing fits your limits the app says which ones and why. A new destination starts with stay length and deadline unselected; "Last trip" keeps its details.
- **Cost breakdown.** Each answer can show what you pay (estimate), the value of your time (not a payment), any lateness penalty (not a payment) and the modeled total used to compare options. Garages show the price source (SpotHero "from" rate or area estimate), the stay window, and that opening hours and spaces are not in our data.
- **New York time.** Sign rules, street-cleaning days and every clock are read in New York time, whatever time zone the phone is set to, including across the daylight-saving changes and overnight stays.
- **NYC only.** Searches that name another state or a city outside the five boroughs (e.g. "Boston, MA") are rejected; place results outside the five boroughs are dropped. With several matches, Enter asks you to confirm the highlighted one instead of taking the first, and the trip screen shows the full address before planning.
- **Your data stays on your phone.** Settings can download your trip log as a file (to share with the study if you choose) or delete everything. Your location is never stored; address searches get it rounded to about 1 km. Offline, or when city records fail to load, the app says so instead of answering, and tries the download again next time.
- **Delivery mode is switched off** until NYC loading rules and vehicle eligibility are modeled.

Verified: street rules, street-cleaning suspensions, garage locations. Estimates: search times, garage prices for your stay, travel times. Unknown: whether any space is open right now.

## Files

- `index.html` — the whole app, one file, no build step
- `tools/simulate-users.js` — drives 100 randomized users through the app with Playwright and reports errors, overflow and contradictions. Set up once with `npm install --no-save playwright && npx playwright install chromium-headless-shell`, then run `node tools/simulate-users.js` (it serves the page itself; pass a number to change the user count)
- `tools/build-blocks.js` — downloads every NYC parking sign and rebuilds `data/tiles/` (run it to refresh the street rules)
- `tools/build-insights.js` — summarizes the sign tiles into `data/insights.json` (curb open at 9am and 6pm per neighborhood) for the Insights tab; run it after `build-blocks.js`
- `tools/build-garages.js` — rebuilds `data/garages.json` (SpotHero-listed garages located by exact building number, plus NYC DCWP active garage licenses)
- `tools/build-asp.js` — rebuilds `data/asp.json` from NYC DOT's alternate side parking suspension calendars
- `tools/regression.js` — accuracy regression tests (200 Central Park W, Financial District, Midtown 9 hr from 5:45am, 1 Aviation Rd, Bushwick 5-min walk, delivery mode, deadline, address search); needs the internet
- `tools/phase1-checks.js` — destination search (out-of-NYC rejection, empty and ambiguous searches, full address shown) and New York time on a phone in another time zone; needs the internet
- `tools/phase1-scenarios.js` — prints the Met Museum and Barclays Center answers at 15 and 30 min for review
- `tools/phase2-checks.js` — search limit, "no option fits your limits", trip reset, cost breakdown totals, garage price source
- `tools/phase3-checks.js` — planning ahead and "I've arrived", daylight saving, overnight street cleaning, number rounding, map marks, alerts, trip history labels, layout at 320/390/1280 px
- `tools/phase4-checks.js` — field outcome logging, trip-log export, delete-all, stale-timer confirmation, refresh mid-search, offline and failed downloads, routing failure, location privacy, no secrets
- `tools/unit-checks.js` — the decision engine with hand-made blocks, garages and clocks (no network): conflicting signs, mid-stay restrictions, cost consistency, search and walk limits, missing data, deadlines and the circling cutoff
- `tools/analyze-field.js` — summarizes testers' exported trip logs against the app's predictions: `node tools/analyze-field.js validation/logs`
- `validation/VALIDATION_PLAN.md`, `validation/stationary-scoresheet.csv` — how to run the stationary and field tests
- `tools/pivot-audit.js` — per neighborhood, where "park farther out" candidate blocks drop out; pass a walk limit, e.g. `node tools/pivot-audit.js 10`
- `tools/tune-model.js` — runs 3,000 random trips through the model and prints the recommendation split

## Team

Yuavan Khubchandani and group · NYU SPS Schack Institute of Real Estate
