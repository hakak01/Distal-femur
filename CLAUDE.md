# Distal Locking Trainer
Owner: orthopaedic surgeon, no programming background. Simple English, replies under 6 lines. Tell him exactly what to tap.
For the retrograde ENTRY page read ENTRY.md only (status, plan and file list in one file). The rest of this file is about the locking pages.
Status is in PROGRESS.md. The plan is in SPEC.md: read ONLY the section of the current phase (`grep -n "^## " SPEC.md`, then that line range).

# Token rules
- Do one step per session, then stop so he can test. No extra features, no refactoring.
- Read only the files the step needs. Use grep and line ranges. Never print whole files.
- Never read lib/, assets/, .gz or tools/build_assets.py. A .glb outside those folders (the sawbone scan) may be read by script; never print it.
- Small edits only. For more than about 60 changed lines, give a 3-line plan and wait for OK.
- Do not start sub-agents.
- Accuracy comes first. Look at pictures and screenshots whenever they help, and check them with measurements.
- Check with `node tools/test_nail.mjs` (entry page: `node tools/test_entry.mjs`) and `node --check`; he tests on the phone or Quest.
- At the end: update PROGRESS.md (max 30 lines), commit, push to main, say "Pushed. Safe to /clear."

# Do not change (tested)
js/nail.js, js/drill.js, js/drr.js, tools/test_nail.mjs, assets/. If one must change, say why first.

# Frame
Limb: mm, +x patient left, +y anterior, +z inferior; origin = joint line between the condyles. Right leg, so lateral = -x.
World: metres, y up, table top 0.92 m. The `limb` group in js/main.js converts (scale 0.001; it is turned only by js/leg.js, so always use limb.matrixWorld). The C-arm never moves with the limb.

# File map
- nail.json: all nail, drill and screw sizes. The only place to change them.
- index.html: start page, four buttons (two locking, two entry). trainer.html, js/main.js: phone/laptop page (trainer.html?bone=sawbone = sawbone module, `SAW` in main.js); `window.app` holds nail, task, carm, drr, shoot(), newCase(rot), drillBy(mm).
- js/nail.js: buildNail, holeView (roundness %), circleHint, scoreLine. Pure maths.
- js/drill.js: DrillTask: aim(tip, dir), advance(mm) -> {load, event}, locked, placeScrew(), metal().
- js/drr.js: X-ray from the CT; setNail(nail), shoot(screen, geom, metal, info), canvases.AP / .LAT.
- js/carm.js: C-arm model and movements; set({orbit, wig, tilt, up, head, med}), projection(), mag.
- js/block.js: Block: 3 touches place the leg on the thermocol block, nudges. It moves the rig, never the limb.
- js/match.js: Match (extends Block, sawbone page only): 4 dots place the twin on the real sawbone, dot 5 tests it. Dot places at the top of the file.
- js/leg.js: LegTurn: two white balls turn the limb (rotation, abduction about the hip); straight(), show(on), grabbables().
- js/steady.js: Steady: smooth(tip, dir, dt) calms hand shake; touch(task, slide) sticks the drill tip to the bone, only the angle follows; slide (right grip) moves it along the bone (held, gap). Used by `app.follow`.
- js/result.js: result card and the last 20 cases (`dlt.results`); main.js `finish` calls it when every hole has a screw.
- js/assets.js: loadAssets, makeHU.
- js/ctfit.js: fitCT (sawbone page only): reshapes the CT leg to the sawbone scan, for its X-ray and skin.
- Copied from hakak01/hip-fracture-vr, NOT connected yet: js/xr.js (enter/exit, controllers, place on table), js/panel.js (in-headset buttons), js/calib.js (rod-tip calibration), js/audio.js (drill sound), js/room.js.
- sawbone/: digital twin (bone.glb, volume.gz, meta.json, same format as assets/ct), made by tools/build_sawbone.py from 3DModel.glb. Never edit by hand; SCALE and cortex are at the top of the script.
- tools/build_assets.py: rebuilds assets/ct (already done).
