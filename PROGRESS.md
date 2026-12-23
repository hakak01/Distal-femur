# PROGRESS
## Done
- Phase 1 core: data, X-ray, nail, drill scoring, phone page. Tested in desktop Chrome (not yet on a phone or Quest).
- Phase 2a: "Enter MR" button on the page; in the headset a small panel with Skin and Exit MR (js/main.js `setupMR`). C-arm shown and skin hidden in MR. Not yet tested on a Quest.

## Current step
Phase 2b, after he confirms 2a works on the Quest. (2b: add its buttons to the same panel, `app.panel`.)

## Waiting for owner
- Real nail sizes for nail.json (diameter, tip-to-hole distances, hole, drill and screw sizes). Now placeholders.

## Known issues
- The nail starts at the top of the scanned part, so its hip end is not shown.
- A faint line across the nail on X-ray where two pieces join.
