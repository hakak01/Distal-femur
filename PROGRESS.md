# PROGRESS
## Done
- Phase 1 core: data, X-ray, nail, drill scoring, phone page. Tested in desktop Chrome (not yet on a phone or Quest).
- Phase 2a: "Enter MR" button on the page; in the headset see js/main.js `setupMR`. C-arm shown and skin hidden in MR. Not yet tested on a Quest.
- Phase 2b: X-ray monitor in the headset (`app.monitor`: screen + button strip `app.panel`), moved with grip. Not yet tested on a Quest.
- Phase 2c: grab the blue ring (orbit, wig-wag) or blue bar (slide) with grip or trigger; left stick = fine wig-wag / orbit. In `setupMR`. He can move the C-arm on the Quest.
- X-ray picture is now fixed to the detector (carm.js `projection`): no jump at 45° orbit; lateral shows hip up, front of thigh left. To be tested.
- Phase 3a part 1: "Tip" button in the headset (`app.xr.calib`, js/calib.js): tip in a dent, trigger, rotate 5 s; saved at any error (over 2 mm marked HIGH); error stays on the button; yellow ball = tip. Not yet tested on a Quest.
- Phase 3a part 2: "Axis" button beside "Tip" (js/calib.js `solveAxis`): rod in a tight straight hole, trigger, slide 5 s; saved at any error (over 2° marked HIGH); thin yellow line = axis. A new tip clears the axis. Not yet tested on a Quest.
- Fine-tune: "Tune" button (off, tip, axis; js/calib.js `nudge`): right stick (rod hand) moves the ball 3 mm/s or tilts the line 2°/s, as he sees it; button then says "tuned". Left stick still moves the C-arm. Not yet tested on a Quest.
- He could not redo a calibration after a high error. Fixed: while calibrating or tuning, the rod hand no longer grabs the C-arm or monitor (`calib.uses`), a held grip was blocking the trigger; frames with lost tracking are skipped. To be confirmed on the Quest.
- Skin button (page and headset): off, faint, solid.

## Current step
He tests on the Quest: yellow ball on the real rod tip, yellow line along the real rod, then "Tune" for both. Phase 2 test (perfect circle using only the C-arm) if not yet done.
Next: Phase 3b, the virtual drill follows the rod: each frame `app.task.aim(tipMM, dirMM)` while not locked. Tip: `calib.tipWorld(state)`; direction: `calib.loadDir(state)` (controller frame, towards the tip), still to be turned into world, then limb mm.

## Waiting for owner
- Real nail sizes for nail.json (diameter, tip-to-hole distances, hole, drill and screw sizes). Now placeholders.

## Known issues
- The nail starts at the top of the scanned part, so its hip end is not shown.
- A faint line across the nail on X-ray where two pieces join.
