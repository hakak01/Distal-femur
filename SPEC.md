# SPEC: Distal Locking Trainer (Quest 3 mixed reality + phone)

## Goal
Practise freehand "perfect circle" distal locking of an antegrade femoral nail: find the circle with the C-arm, put the drill tip on it, line up with the beam, drill, place the screw. Personal practice only.

## Fixed choices
Right femur, fracture already reduced, nail already in. Nail and C-arm are virtual. Physical props: a stiff rod (15 cm or shorter) on the right controller = drill; a thermocol block = the bone. Plain three.js + WebXR, no build step, GitHub Pages.
Retrograde nailing will be a second page in this repo later. Do not prepare for it now.

## Phase 1: core. DONE, tested
X-ray with see-through nail holes, hidden nail twist, roundness %, hints, drill scoring, screw length, phone page.

## Phase 2: headset view (no calibration yet)
2a. Buttons "Enter MR" and "Exit MR" using js/xr.js (immersive-ar, transparent background). Show the C-arm model (carm.c, carm.support) only in the headset. Hide the skin by default in MR, with a Skin button.
2b. X-ray monitor: a 40 cm plane showing the last drr canvas, beside the leg at eye height, movable with grip. Under it a js/panel.js strip: X-ray, Live, AP, Lateral, Zoom, Hints, New case, Exit MR.
2c. Move the C-arm by hand: ring = orbit and wig-wag, bar = slide. Use carm.grabRing, grabBar, dragTo, release. Copy only the small grabbable blocks from hip-fracture-vr js/main.js (grep "ringWorld" and "barWorld").
     Left stick = fine C-arm control: left/right wig-wag, up/down orbit, 10 degrees per second.
Test: he finds a perfect circle in the headset using only the C-arm.

## Phase 3: real drill
3a. Rod tip: js/calib.js pivot calibration. Target 2.0 mm or less, but always save a higher error (owner's choice), marked HIGH; he then fine-tunes tip and axis by stick. Then an axis step: he slides the rod through a tight straight hole for 5 s, fit a line = drill direction. Copy the solver only: grep "axisSolve" in hip-fracture-vr js/toolcal.js. Save in localStorage. Show both errors.
3b. The virtual drill follows the rod: each frame app.task.aim(tipMM, dirMM) while not locked.
3c. Block: thermocol block at the table edge, one side face vertical and facing him = lateral side. He touches 3 marks on that face with the rod tip: top-hip corner, top-foot corner, bottom-foot corner. Build a frame from them. Move the limb group so that:
     - the block face is the plane x = -26 mm, square to the x axis (lateral cortex at the holes),
     - the centre of the face is at y = 19, z = -75 mm,
     - the long side of the face runs along z, hip end = -z.
     The virtual skin then floats about 2 to 3 cm in front of the block. This is intended: touching thermocol = touching bone. Nudge buttons 1 mm and 1 degree. Save in localStorage. "Redo block" button.
     The real cortex slopes, so real and virtual contact differ by up to about 3 mm. Treat tip within 4 mm of virtual bone while touching the block as contact.
Test: touch the block. The virtual tip should sit on the bone within about 2 mm.

## Phase 4: drilling feel
4a. Right trigger = drill motor. Depth follows how far the rod is pushed along the locked line (max 12 mm/s), only while the trigger is held; call app.drillBy. B = pull out. A = place screw. Left X = X-ray, left Y = Lateral.
4b. Buzz from advance(): load sets strength; short sharp pulse on 'locked', double strong pulse on 'metal', single long pulse on 'far-cortex'. Sound: js/audio.js drill(on, load).
4c. Locked line: if the rod leaves the line by more than 3 mm or 5 degrees, red text "Drill bending", no advance.
4d. Pass result always shows the true error in mm and degrees, also when assistMm forgave it.

## Phase 5: result card. Card and list WRITTEN, not yet tested. Levels not done
Per case: both screws in, shots, attempts, time, worst error, roundness at the moment of drilling. Keep the last 20 cases in localStorage and show a simple list. No grades against other surgeons: no validated norms for this simulator.
Levels: Easy (twist 0, hints on), Normal (twist up to 12, hints off).

## Phase 6: sawbone module (owner OK, 25 Dec 2026)
His real right distal femur sawbone and its Kiri scan (3DModel.glb) laid over each other. He touches the bone with the rod, he does NOT drill it.
6.1 Start page and sawbone page. DONE.
6.2 WRITTEN, he must judge it. X-ray of the sawbone looks like the CT module (made-up skin, muscle, spongy bone, patella, tibia); Skin button on the sawbone page.
6.3 WRITTEN, not yet tested. Match in the headset instead of Block: his own 5 pencil dots (lateral epicondyle, medial side, front of lateral condyle, front of shaft = fit; lateral shaft = test), shown as dots on the twin; he touches the same spots with the rod tip, the rig moves (never the limb), error in mm shown. The 5th touch, near the upper hole, tests the match, not only the fit error of the 4 marks. Optional later: slide the tip on the bone to refine.
6.4 WRITTEN, not yet tested. Touch only: the rod cannot go in, so depth grows with the trigger while the tip rests on the bone, not with the push.

## Known limits to state in the help text
Tracking is not sub-millimetre with a rod, so assistMm (nail.json) forgives 1 mm. Thermocol does not copy drill slip on cortex. Old holes in the block guide the rod: shift the block or use a fresh face, then redo the 3 touches.
