# PROGRESS
## Done
- Phase 1 core: data, X-ray, nail, drill scoring, phone page. Tested in desktop Chrome (not yet on a phone or Quest).
- Phase 2a: "Enter MR" button on the page; in the headset see js/main.js `setupMR`. C-arm shown and skin hidden in MR. Not yet tested on a Quest.
- Phase 2b: X-ray monitor in the headset (`app.monitor`: screen + button strip `app.panel`), moved with grip. Not yet tested on a Quest.
- Phase 2c: grab the blue ring (orbit, wig-wag) or blue bar (slide) with grip or trigger; left stick = fine wig-wag / orbit. In `setupMR`. He can move the C-arm on the Quest.
- X-ray picture is now fixed to the detector (carm.js `projection`): no jump at 45° orbit; lateral shows hip up, front of thigh left. To be tested.
- Phase 3a part 1: "Tip" button in the headset (`app.xr.calib`, js/calib.js): tip in a dent, trigger, rotate 5 s; saved at any error (over 2 mm marked HIGH); error stays on the button; yellow ball = tip. Not yet tested on a Quest.
- Phase 3a part 2: "Axis" button beside "Tip" (js/calib.js `solveAxis`): rod in a tight straight hole, trigger, slide 5 s; saved at any error (over 2° marked HIGH); thin yellow line = axis. A new tip clears the axis. Not yet tested on a Quest.
- Fine-tune: "Tune" button (off, tip, axis; js/calib.js `nudge`): right stick (rod hand) moves the ball 3 mm/s or tilts the line 2°/s, as he sees it; button then says "tuned". Left stick still moves the C-arm. Not yet tested on a Quest. He could not redo a calibration after a high error. Fixed: while calibrating or tuning, the rod hand no longer grabs the C-arm or monitor (`calib.uses`), a held grip was blocking the trigger; frames with lost tracking are skipped. To be confirmed on the Quest.
- Phase 3b: the virtual drill follows the rod (`app.follow` in js/main.js `setupMR`), also on X-ray, once Tip AND Axis are saved. Drill hidden while calibrating or tuning. Not yet tested on a Quest.
- Skin button (page and headset): off, faint, solid. Drill bit: spiral grooves and a sharp point in 3D (js/main.js `drillBit`) and now also on X-ray (js/drr.js `fluteChord`, owner approved). Checked by code only, not yet seen on a screen.
- Phase 3c (js/block.js): "Block" button, 3 touches with the rod tip (top corner hip end, top corner foot end, bottom corner foot end; 0.5 s each). "Fit" button picks a direction, the 2 small buttons move the leg 1 mm or 1 degree. Saved; a saved block shows "check" in a new session. Changed from SPEC: the rig moves, not the limb, so the limb stays unrotated and the C-arm and X-ray maths stay valid. Not yet tested on a Quest.
- Phase 4a (js/main.js `app.buttons`, `app.follow`): right trigger = motor; depth follows the rod push along the locked line, max 12 mm/s. Right A = screw, B = pull out; left X = X-ray, Y = Lateral. Needs Tip and Axis. Then the right trigger no longer grabs the C-arm (`xr.keep`); the left hand still does. Short result on the bottom line of the panel. Checked by code only, not yet tested on a Quest.
- Phase 4b (js/main.js `app.feel`): buzz and drill sound while the motor runs, stronger in hard bone; short pulse = locked, double = metal, long = far cortex. Not yet tested on a Quest.
- Phase 4c (`app.follow`, `app.bend`): rod over 3 mm or 5° off the drilled line = red "Drill bending" on the panel, no advance until it is back. Phase 4d (`trueError`): every result shows the true error in mm and degrees, on the page and on the last line of the panel. mm = furthest distance from the hole's centre line inside the nail.
- Steady hand (js/steady.js, his request): shake is smoothed; within 4 mm of bone the drill tip rests on it (buzz, click, green edge round the X-ray, "ON BONE" on the panel), it slides along the bone with the hand (he did not want it stuck); shake under 1 mm is ignored, a tilt alone does not move it; lift 8 mm to free it. Depth = push from where the motor started. Checked by code only, not yet tested on a Quest.
- C-arm grab (his request, js/carm.js `grabRing`, `dragTo`): second blue ring on the X-ray tube, which is on his side in the lateral. Near lateral: hand up/down = roll (orbit), hand to hip/foot = swing in the coronal plane (wig-wag), tilt stays. Near AP: roll and tilt. The calibrated rod hand cannot grab the tube, the left hand can. Not yet tested on a Quest.
- Leg turn (his request, js/leg.js): two white balls on white lines, MR only: in front of the leg = rotation (60° each way), lateral side = abduction 30° / adduction 20° about the hip (hip taken 420 mm above the joint line). The C-arm and X-ray stay fixed in the room; the picture changes at the next X-ray or with Live. New case, Block and Exit MR put the leg straight. Off while the drill is in bone; the calibrated rod hand cannot grab them. Not yet tested on a Quest.

## Current step
He tests the tube ring and the white balls first: Lateral, Live on, make both holes round with the C-arm, then with the leg. Then the sliding tip (if "Drill bending" comes too often in the air, ask him about wider limits than 3 mm / 5°), then Phase 3 and 4 on the Quest: Tip, Axis, Block, drill, feel, sound, bending text, error line.
Next: Phase 5, result card (SPEC.md).

## Waiting for owner
- Real nail sizes for nail.json (diameter, tip-to-hole distances, hole, drill and screw sizes). Now placeholders.
- Sawbone module (his idea, second page beside the thermocol one; not started): scan = 3DModel.glb (root). Checked: one clean piece, 176k triangles, only the cut shaft end open; file units metres give about 76 mm across the condyles, 200 mm long. Needs from him: true width and length, side, drill or touch only, OK to the plan. The inside (cortex, marrow) must be made up for the X-ray.
## Known issues
- The nail starts at the top of the scanned part, so its hip end is not shown.
- A faint line across the nail on X-ray where two pieces join.
