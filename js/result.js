// Result card: one record per finished case (a screw in every nail hole), the last 20 kept on this device.
// Only his own numbers side by side: no grades, there are no validated norms for this simulator.
const KEY = 'dlt.results', KEEP = 20;

/** true when every nail hole has a screw */
export const finished = (nail, screws) => nail.holes.every((_, i) => screws.some(s => s.hole === i));

/** record: d date, b bone, mr headset, shots, xs X-ray seconds, tries, t seconds, mm and deg = worst true error of the screws, round = % per hole on the last lateral X-ray before drilling (null = none) */
export const record = ({ bone, mr, shots, seconds, tries, time, screws, round }, now = Date.now()) => ({
  d: now, b: bone, mr, shots, xs: Math.round(seconds), tries, t: Math.round(time),
  mm: +Math.max(...screws.map(s => s.score.off)).toFixed(1), deg: +Math.max(...screws.map(s => s.score.angleDeg)).toFixed(1),
  round: round.map(r => r == null ? null : Math.round(r)),
});

const clock = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const rounds = r => r.round.map(x => x ?? '–').join('/') + '%';
/** two short lines for the headset panel */
export const shortCard = r => [`Done: ${r.shots} shots, ${r.tries} tries, ${clock(r.t)}`, `Worst ${r.mm} mm ${r.deg}°, round ${rounds(r)}`];
/** full text for the page */
export const card = r => `Case finished.\nX-ray shots ${r.shots} (${r.xs} s), drill attempts ${r.tries}, time ${clock(r.t)}.\nWorst error ${r.mm} mm, ${r.deg}°. Roundness when drilling: ${rounds(r)}.`;

export function load() { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
export function save(r) { const a = [r, ...load()].slice(0, KEEP); try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* ignore */ } return a; }

/** newest first, into the table body */
export function draw(body, list = load()) {
  body.replaceChildren(...list.map(r => {
    const tr = document.createElement('tr'), day = new Date(r.d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    for (const x of [`${day}, ${r.b}${r.mr ? ', MR' : ''}`, r.shots, r.tries, clock(r.t), `${r.mm} mm, ${r.deg}°`, rounds(r)]) tr.insertCell().textContent = x;
    return tr;
  }));
}
