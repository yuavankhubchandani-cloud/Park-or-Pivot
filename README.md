# Park or Pivot

A one-answer parking app for New York. Tell it where you're going, how long you'll stay and when you need to be there. It compares circling for street parking, taking a garage, or parking a little further out and walking, and tells you which one, plus how long to circle before giving up.

Built for Urban Real Estate Economics at NYU Schack (Build phase, December 2026).

## Run it

Open `index.html` in a browser, or visit the GitHub Pages link for this repo. Location and the embedded Google map need the page to be served over https (GitHub Pages does this).

## How it decides

For each option it adds up: money you pay, your time (default $25/hour, change it in settings), the chance of a ticket ($65 meter, $115 double-parking), and a penalty for being late. Lowest wins. The circling limit is the minute at which circling costs more than the recommended alternative, or the minute you'd be late, whichever comes first.

Search times are estimates from published averages and our interviews, and improve as you log your own trips with the timer. Garage prices are SpotHero "from" rates (December 2026) in nine neighborhoods, estimates elsewhere.

## Files

- `index.html` — the whole app, one file, no build step
- `tools/simulate-users.js` — drives 100 randomized users through the app with Playwright and reports errors, overflow and contradictions
- `tools/tune-model.js` — runs 3,000 random trips through the model and prints the recommendation split

## Team

Yuavan Khubchandani and group · NYU SPS Schack Institute of Real Estate
