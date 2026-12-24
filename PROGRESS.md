# PROGRESS
## Done
- Phase 1 core: data, X-ray, nail, drill scoring, phone page. Tested in desktop Chrome (not yet on a phone or Quest).
- Phase 2a: "Enter MR" button on the page; in the headset see js/main.js `setupMR`. C-arm shown and skin hidden in MR. Not yet tested on a Quest.
- Phase 2b: X-ray monitor in the headset (`app.monitor`: screen + button strip `app.panel`), moved with grip. Not yet tested on a Quest.
- Phase 2c: grab the blue ring (orbit, wig-wag) or blue bar (slide) with grip or trigger; left stick = fine wig-wag / orbit. In `setupMR`. He can move the C-arm on the Quest.
- X-ray picture is now fixed to the detector (carm.js `projection`): no jump at 45° orbit; lateral shows hip up, front of thigh left. To be tested.
- Phase 3a part 1: "Rod tip" button in the headset (`app.xr.calib`, js/calib.js): tip in a dent, trigger, rotate 5 s; accepts 2.0 mm or less; error stays on the button; yellow ball = tip. Not yet tested on a Quest.
- Skin button (page and headset): off, faint, solid.

## Current step
He tests on the Quest: the yellow ball sits on the real rod tip, error 2 mm or less. Phase 2 test (perfect circle using only the C-arm) if not yet done.
Next: Phase 3a part 2, the axis step ("Rod axis" button at x 205 beside "Rod tip"; solver: `axisSolve` and `fitLine` in hip-fracture-vr js/toolcal.js). A new tip must clear the saved axis.

## Waiting for owner
- Real nail sizes for nail.json (diameter, tip-to-hole distances, hole, drill and screw sizes). Now placeholders.

## Known issues
- The nail starts at the top of the scanned part, so its hip end is not shown.
- A faint line across the nail on X-ray where two pieces join.
