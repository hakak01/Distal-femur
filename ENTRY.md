# Retrograde nail entry page: entry.html (CT knee) and entry.html?bone=sawbone
Read this file only. Frame, token rules and "accuracy first" are in CLAUDE.md. Sizes and colour limits: entry.json (placeholders, not validated).

## What it trains
Guide wire entry for a retrograde femoral nail: tip at the right point in front of the notch, wire in line with the canal on AP and on a TRUE lateral, 40 mm deep, then open with the reamer. He stands at the foot. Femur flat, knee bent about 45°.
The right answer is worked out from each bone, not fixed: the middle of the canal (z -86 to -190) is carried down to the joint with the nail bow (js/entry.js `planEntry`). CT leg: 15 mm in front of the notch edge, in the middle of the notch. Sawbone: 10 mm in front, 1 mm lateral. Cadaver papers: 12 mm in front of the PCL (Krupp 2003), 6 mm (Carmack 2003), 14 to 20 mm (Morgan 2008); on X-ray 4 mm medial to the notch (Eur J Orthop Surg Traumatol 2024;34). AO: middle of the notch on AP, in the extension of Blumensaat's line on the lateral.

## Files
- entry.html, js/entry-main.js: the page and the headset part (built from main.js; main.js itself is not changed). `window.app`: plan, task, carm, drr, geoms, newCase(), drillBy(mm), pullOut(), ream().
- js/entry.js: pure maths. canalCentre, planEntry, EntryTask (same shape as DrillTask, so js/steady.js works), score, viewHint, effect, report.
- js/endblock.js: CT page, 3 touches on the END face of the thermocol block. Sawbone page uses js/match.js as it is (same 5 dots, same saved match as the locking page).
- assets/knee/: CT leg with the knee bent 45°, + labels.gz (1 femur, 2 tibia and fibula, 3 patella). Made by tools/build_knee.py (`python3 tools/build_knee.py 45`). Never edit by hand.
- tools/test_entry.mjs: 22 checks on both bones. Run it after every change of js/entry.js or entry.json.
- Used unchanged: carm, drr, xr, panel, calib, steady, match, block, ctfit, assets, audio.

## Buttons in the headset
Right: trigger = drill, A = open with the reamer, B = pull out, grip = slide the tip on the bone. Left: X = X-ray, Y = AP / lateral, stick = fine C-arm. Tip, Axis, Tune as on the locking page (same saved values).
Lines = canal line (green) and Blumensaat's line (blue) on the X-ray. Level easy: true views, hints. Level normal: leg secretly rotated 4 to 10°, no hints.

## Done
R1 entry page. Tested: maths in node, both pages in desktop Chrome, whole headset flow (Match with 5 dots, block with 3 touches, shaky hand 1 mm / 1°, drill, pull out, ream, exit, enter again) in Meta's Quest emulator (iwer). The 5-dot match of js/match.js was run for the first time there: 0.3 mm. NOT yet tested on a real Quest.

## Current step
He tests on the Quest: sawbone page first (Tip, Axis, Match, touch the notch, X, Y, trigger, A), then writes what is wrong.

## Next, one per session, only after his OK
- R2 nail in: nail pushed along the reamed track, its end judged against Blumensaat's line on the lateral (must not stand out into the joint).
- R3 distal locking through the aiming arm: side to side screws, length judged on AP and on an oblique view because the condyles are not square; too long, too short, or in the notch.
- R4 front to back locking at the hip end, freehand perfect circle (needs a CT that reaches the lesser trochanter: this volume stops 235 mm above the joint).
- Option: fracture preview, the distal fragment tilted by the measured degrees.

## Known limits
- Bent knee is made by computer. Real nail sizes are still missing. Knee angle 45° was chosen by measuring this leg: at 30° the best wire line touches the tibia, at 70° the patella; at 45° there are 11 and 14 mm.
- The fracture tilt is geometry only (angle between track and canal). The real nail bends and can also slide in a wide canal.
- The reamer hole is not drawn as a hole in the X-ray. Sawbone page: no tibia or patella collision check.
