/** Writes ../board.html: every idea, today and the options, side by side. node board.mjs */
import fs from 'node:fs';

const IDEAS = [
  ['01-home', '1. Home', 'What do I need right now?', [
    ['before-home', 'Today', 'Two match buttons, a pods button and two stats blocks before your last games.'],
    ['home-a', 'A. Tonight', 'The top card is the next useful thing: the running game, Play again, or New match.', 'pick'],
    ['home-b', 'B. The table is the home', 'Opens on your usual four seats. Tap a seat to change it, then Start. The bold one.'],
    ['home-c', 'C. Tidy up', 'Same screen, less of it. A small change.']]],
  ['02-tracker', '2. Live tracker', 'Four people around one phone, or four phones around one table.', [
    ['before-tracker', 'Today', 'Buttons at both ends. You pass the turn by tapping the next player’s name.'],
    ['tracker-a', 'A. Centre button', 'Pass, Undo and the rest where all four can reach. Bigger frames.', 'pick'],
    ['tracker-b', 'B. Drag a hit', 'Drag from attacker to victim, pick the number. Records who hit whom.'],
    ['tracker-c', 'C. My seat', 'On your own phone: your life is big, tap whoever hit you.']]],
  ['03-trust', '3. Never lose a change', 'Bad signal should not change the score.', [
    ['before-trust', 'Today, no signal', 'Marco loses 5 life. The screen says 15.'],
    ['before-trust2', 'Today, signal back', 'Marco is at 20 again. The five points are gone.'],
    ['trust-a', 'Proposed', 'Changes wait on the phone and say so. Undo names what it will undo.', 'pick']]],
  ['04-commander-damage', '4. Commander damage', 'Who hit you, and for how much?', [
    ['before-cmd', 'Today', 'Small buttons, and long names push the total out of 21 off the screen. Nothing says that life drops too.'],
    ['cmd-a', 'A. Bigger rows', 'Thumb-sized buttons, all opponents visible, and what it does to life.', 'pick'],
    ['cmd-b', 'B. Tap the commander', 'Tap to add one, hold for five. Quicker, prettier, a little harder to correct.']]],
  ['05-setup', '5. Setting up a match', 'From about 43 taps for a first game to roughly 15.', [
    ['before-setup-empty', 'Today, new account', 'A message and no button.'],
    ['before-setup', 'Today', 'Players first, then a deck for each in a separate window.'],
    ['setup-a', 'Proposed', 'Name and commander per seat, plain text. Or the same table in one tap.', 'pick']]],
  ['06-finish', '6. Finishing and playing again', 'The third game of the night should take one tap.', [
    ['before-close', 'Today: finish', 'Winner and reason are both required.'],
    ['before-results', 'Today: results', 'New Match opens a blank form.'],
    ['finish-a', 'Finish', 'The last one standing is already selected. The reason is optional.', 'pick'],
    ['finish-b', 'Results', 'Tonight’s score, next game filled in, Play again.', 'pick'],
    ['finish-c', 'Night card', 'Something to share when the pod is done.']]],
  ['07-story', '7. The story of a match', 'See how the game went.', [
    ['before-detail', 'Today', 'Numbers for each player, then a long log.'],
    ['story-a', 'Proposed', 'Life totals over time, deaths marked. Recap and log one tap away.', 'pick']]],
  ['08-pod', '8. The pod page', 'A home for the group.', [
    ['before-pod', 'Today', 'Members and a red Delete button.'],
    ['pod-a', 'Proposed', 'Invite, start a match, standings and last games.', 'pick']]],
  ['09-history', '9. History by night', 'Did I win?', [
    ['before-history', 'Today', '“Win” means somebody won.'],
    ['history-a', 'Proposed', '“You won” or “Ana won”, grouped by night, with quick filters.', 'pick']]],
  ['10-readable', '10. Text you can read', 'Both pictures are the real app. One colour value differs.', [
    ['before-results', 'Today', 'Dim grey, contrast 2.0 to 2.7.'],
    ['after-results', 'Proposed', 'Lighter grey, contrast 4.6 to 6.1.', 'pick']]],
];

const esc = (s) => s.replace(/&/g, '&amp;');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>App improvements: the board</title>
<style>
:root{--bg:#10141a;--sf:#1c222e;--t:#e8ecf4;--t2:#b6c7e8;--g:#e9c400;--bd:#3a4554}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t);font:16px/1.5 "Work Sans",system-ui,sans-serif}
h1,h2,h3{font-family:"Noto Serif",Georgia,serif;margin:0;line-height:1.25}
.top{padding:36px 40px 12px;max-width:900px}h1{font-size:32px}.top p{color:var(--t2)}
nav{display:flex;flex-wrap:wrap;gap:8px;padding:0 40px 8px}nav a{color:var(--t);border:1px solid var(--bd);border-radius:4px;padding:9px 12px;text-decoration:none;font-size:14px}nav a:hover,nav a:focus-visible{border-color:var(--g)}
.idea{padding:36px 40px;border-top:1px solid #2c3544;overflow-x:auto}
h2{font-size:25px}.lead{color:var(--t2);margin:4px 0 20px}
.row{display:flex;gap:30px;align-items:flex-start}
figure{margin:0;width:300px;flex:none}figure img{width:300px;display:block;border-radius:16px;border:1px solid var(--bd)}
figure.pick img{outline:2px solid var(--g);outline-offset:3px}
figcaption{padding:0 2px 14px;min-height:128px;display:flex;flex-direction:column;justify-content:flex-end}h3{font-size:18px}figcaption p{margin:4px 0 0;color:var(--t2);font-size:14.5px;line-height:1.45}
.tag{color:var(--g);font-size:13px;font-weight:600}
@media (max-width:700px){.top,.idea{padding-left:16px;padding-right:16px}nav{padding:0 16px}}
</style></head><body>
<header class="top"><h1>App improvements: the board</h1><p>Nothing here is built. The gold outline is my pick. “Today” is the real app on made-up games; the rest are drawings. Commander art is an abstract stand-in. Details, sizes and risks are in APP_IMPROVEMENTS.md.</p></header>
<nav>${IDEAS.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join('')}</nav>
${IDEAS.map(([id, t, lead, figs]) => `<section class="idea" id="${id}"><h2>${esc(t)}</h2><p class="lead">${esc(lead)}</p><div class="row">${figs.map(([f, n, d, pick]) => `<figure class="${pick ?? ''}"><figcaption>${pick ? '<span class="tag">My pick</span>' : ''}<h3>${esc(n)}</h3><p>${esc(d)}</p></figcaption><img src="screens/${f}.png" width="300" alt="${esc(n + ': ' + d)}"></figure>`).join('')}</div></section>`).join('\n')}
</body></html>
`;
fs.writeFileSync(new URL('../board.html', import.meta.url), html);
const missing = IDEAS.flatMap((i) => i[3]).map((f) => f[0]).filter((f) => !fs.existsSync(new URL(`../screens/${f}.png`, import.meta.url)));
console.log(missing.length ? 'missing: ' + missing.join(', ') : 'all pictures present');
