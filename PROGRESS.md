# PROGRESS
## Done
- Phase 1 core: data, X-ray, nail, drill scoring, phone page. Tested in desktop Chrome (not yet on a phone or Quest).
- Phase 2a: "Enter MR" button on the page; in the headset see js/main.js `setupMR`. C-arm shown and skin hidden in MR. Not yet tested on a Quest.
- Phase 2b: X-ray monitor in the headset (`app.monitor`: screen + button strip `app.panel`), moved with grip. Not yet tested on a Quest.
- Phase 2c: grab the blue ring (orbit, wig-wag) or blue bar (slide) with grip or trigger; left stick = fine wig-wag / orbit. In `setupMR`. Not yet tested on a Quest.
- Skin button (page and headset): off, faint, solid.

## Current step
He tests all of Phase 2 on the Quest: find a perfect circle using only the C-arm. Then Phase 3 (real drill).

## Waiting for owner
- Real nail sizes for nail.json (diameter, tip-to-hole distances, hole, drill and screw sizes). Now placeholders.

## Known issues
- The nail starts at the top of the scanned part, so its hip end is not shown.
- A faint line across the nail on X-ray where two pieces join.
