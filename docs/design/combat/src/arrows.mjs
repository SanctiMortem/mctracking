/**
 * The damage arrows board (docs/design/combat/arrows.html): one phone that plays the blow four ways (today's line and
 * three arrows that stay), over four cases. The owner picks; nothing is built before.   node docs/design/combat/src/arrows.mjs
 */
import fs from 'node:fs';
import { cd, kitCss } from './kit.mjs';

/** id: [cast key, power/toughness] */
const CARDS = {
  hellkite: ['hellkite', '6/6'], atarka: ['atarka', '6/4'], tyrant: ['tyrant', '6/5'], knight: ['knight', '2/2'], viper: ['viper', '1/1'], shaman: ['shaman', '2/2'], goblin: ['goblin', '1/1'],
  shinobi: ['shinobi', '5/4'], celebrant: ['celebrant', '4/1'], raptor: ['b4', '3/3'], a7: ['a7', '3/2'], strix: ['strix', '1/1'],
  spile: ['spirit', '1/2', 8], s1: ['spirit', '1/2'], s2: ['spirit', '1/2'], s3: ['spirit', '1/2'],
};
const SK = '<svg class="sk" viewBox="0 0 16 16" width="22" height="22"><path fill="currentColor" fill-rule="evenodd" d="M8 1.5c-3.3 0-5.5 2.3-5.5 5.2 0 1.8.8 3.1 2 3.9v2.4c0 .6.4 1 1 1h5c.6 0 1-.4 1-1v-2.4c1.2-.8 2-2.1 2-3.9 0-2.9-2.2-5.2-5.500-5.200zM5.800 6a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800zm4.400 0a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800zM7.300 11.800h1.400L8 10.300z"/></svg>';
const HTML = Object.fromEntries(Object.entries(CARDS).map(([id, [k, pt, n]]) => [id, cd({ k, pt, n }, 44) + SK]));
const SMALL = { op: ['strix', 'a7', 'mustatk', 'a6', 'a8', 'infiltrator', 'a10', 'goldspanA'].map((k) => cd(k, 27)).join(''), me: ['mystic', 'goldspan', 'lathliss', 'shaman', 'viper', 'knight', 'hellkite', 'atarka', 'tyrant'].map((k) => cd(k, 30)).join('') };
const SPELL = cd('tempest', 96);

const css = `
:root{--page:#0b0e13;--ink:#e8ecf4;--ink2:#b6c7e8;--dimw:#8a95a8;--rule:#232b38;--gold:#e9c400}
*{box-sizing:border-box}html{background:var(--page)}body{margin:0;background:var(--page);color:var(--ink);font:400 16px/24px WS,system-ui,sans-serif}
main{max-width:1040px;margin:0 auto;padding:28px 20px 80px}
h1{font:700 30px/36px NS,Georgia,serif;margin:0 0 6px;text-wrap:balance}h2{font:700 21px/28px NS,Georgia,serif;margin:44px 0 8px}
p{margin:8px 0;color:var(--ink2);max-width:70ch}p.q{color:var(--ink);border-left:2px solid var(--gold);padding-left:14px;font-style:italic}
.top{display:flex;gap:36px;align-items:flex-start;flex-wrap:wrap;margin-top:22px}
.side{flex:1;min-width:290px;max-width:520px}
.grp{margin-bottom:16px}.grp>span{display:block;font:600 11px/16px WS,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--dimw);margin-bottom:6px}
.grp div{display:flex;flex-wrap:wrap;gap:6px}
button{font:600 14px/20px WS,sans-serif;color:var(--ink);background:#161b24;border:1px solid #3a4554;border-radius:9px;padding:8px 13px;cursor:pointer}
button.on{background:var(--gold);color:#10141a;border-color:var(--gold)}button:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
button.play{border-color:var(--gold);color:var(--gold)}
.what{border:1px solid var(--rule);border-radius:12px;padding:14px 16px;margin-top:6px}.what b{font:700 17px/24px NS,Georgia,serif;color:var(--ink)}.what p{margin:6px 0 0;font-size:15px;line-height:22px}
.what dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:10px 0 0;font-size:14px;line-height:20px}.what dt{color:var(--dimw)}.what dd{margin:0;color:var(--ink)}
.tw{overflow-x:auto}table{border-collapse:collapse;font-size:14.500px;line-height:21px;min-width:640px}th,td{text-align:left;vertical-align:top;padding:8px 14px 8px 0;border-bottom:1px solid var(--rule)}th{font:600 11px/16px WS,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--dimw)}td:first-child{color:var(--ink);font-weight:600;white-space:nowrap}td{color:var(--ink2)}
ul{color:var(--ink2);padding-left:20px;max-width:72ch}li{margin:6px 0}
.pick{border:1px solid var(--gold);border-radius:12px;padding:14px 18px;max-width:72ch}.pick b{color:var(--gold)}
/* the phone */
.ph.ar{width:375px;height:640px;isolation:isolate;display:flex;flex-direction:column}
.ar .hd{z-index:2}.ar .ch strong,.ar .me strong{transition:color .25s}.ar .hit strong{color:var(--r)}
.stg2{position:relative;flex:1;background:var(--bg2)}
.bb{flex:none;height:64px;background:var(--sf);border-top:1px solid var(--bd);display:flex;align-items:center;gap:8px;padding:0 12px;z-index:2}.bb span{flex:1;color:var(--t2);font-size:12px}.bb i{border:1px solid var(--bd2);border-radius:10px;padding:9px 14px;color:var(--mu);font:600 12px WS}
.k{position:absolute;z-index:5;width:44px;height:62px}.k .cd{transition:opacity .2s}.k .sk{display:none;position:absolute;left:50%;top:14px;margin-left:-11px;color:#e8ecf4}
.k .cd .pt{width:auto;margin:0;position:absolute;right:0;bottom:0;left:auto;font:400 12px/14px NS;padding:0 3px;background:var(--sf);color:var(--tx);border-radius:3px 0 0 0}
.k.dead .cd{opacity:.42}.k.dead .sk{display:block}.k.hurt .cd .pt{background:var(--r);color:#fff}
.k.lit{z-index:22}.k.lit .cd{box-shadow:0 0 0 1px rgba(217,96,112,.55),0 0 22px 7px rgba(217,96,112,.5)}
.lane{position:absolute;left:0;right:0;top:64px;height:204px;background:rgba(233,196,0,.035);border-top:1px solid rgba(233,196,0,.3);border-bottom:1px solid var(--g);box-shadow:0 8px 18px -10px rgba(233,196,0,.35)}
.lb{position:absolute;top:70px;transform:translateX(-50%);font:600 10.500px/14px WS;color:var(--g);white-space:nowrap}
.rest{position:absolute;left:0;right:0;display:flex;justify-content:center;gap:5px;opacity:.55}
.dim{position:absolute;inset:0;background:rgba(16,20,26,.62);z-index:20}
.spell{position:absolute;z-index:25;left:139.500px;top:64px;width:96px;border-radius:5px;box-shadow:0 0 0 1px rgba(233,196,0,.55),0 10px 22px rgba(0,0,0,.55)}.spell .cd{border-radius:5px}
.plate{position:absolute;z-index:26;left:50%;transform:translateX(-50%);top:208px;background:var(--el);border:1px solid var(--bd2);border-radius:10px;padding:6px 13px;font:400 13px/17px WS;white-space:nowrap;box-shadow:0 6px 14px rgba(0,0,0,.4)}
.arl{position:absolute;inset:0;pointer-events:none;z-index:30}.arl.un{z-index:3}
.ag{position:absolute;width:0;height:0}
.ar-s{position:absolute;top:-1.250px;height:2.500px;border-radius:1px;background:var(--c);box-shadow:0 0 0 1px rgba(5,7,10,.72)}
.ar-s.old{top:-1px;height:2px;box-shadow:none;background:linear-gradient(90deg,rgba(233,196,0,0),#e9c400 70%,#e8ecf4)}
.ar-h{position:absolute;top:-5.500px;left:0;width:12px;height:11px;opacity:0}.ar-h svg{display:block}
.ar-n{position:absolute;transform:translate(-50%,-50%);opacity:0;background:var(--bg);border:1px solid var(--c);color:var(--tx);font:700 11px/16px WS;min-width:18px;text-align:center;padding:0 4px;border-radius:9px}
.frl{position:absolute;inset:0;pointer-events:none;z-index:4}
.fr{position:absolute;border-radius:7px}.k .cd{overflow:visible}
.fr.line{border:1px solid rgba(233,196,0,.5)}.fr.line.pick{border-color:rgba(233,196,0,.24)}
.fr.tray{background:rgba(182,199,232,.1)}.fr.tray.pick{background:rgba(182,199,232,.05)}
.fr.corners i{position:absolute;width:9px;height:9px;border:0 solid rgba(233,196,0,.6)}.fr.corners.pick i{border-color:rgba(233,196,0,.28)}
.fr.corners i:nth-child(1){left:0;top:0;border-width:1px 0 0 1px;border-top-left-radius:7px}.fr.corners i:nth-child(2){right:0;top:0;border-width:1px 1px 0 0;border-top-right-radius:7px}
.fr.corners i:nth-child(3){left:0;bottom:0;border-width:0 0 1px 1px;border-bottom-left-radius:7px}.fr.corners i:nth-child(4){right:0;bottom:0;border-width:0 1px 1px 0;border-bottom-right-radius:7px}
.rg{position:absolute;font:600 10.500px/14px WS;color:var(--t2);letter-spacing:.04em}.rgl{position:absolute;left:0;right:0;top:232px;border-top:1px solid var(--bd)}
.spell.osp{top:98px;transform:scale(.62);transform-origin:50% 50%;z-index:21}
.mo{position:absolute;inset:0}
svg.sprk{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.spk{position:absolute;left:-1.500px;top:-1.500px;width:3px;height:3px;border-radius:50%;background:#e8ecf4;box-shadow:0 0 0 3px rgba(233,211,93,.22);opacity:0}
.spn{position:absolute;transform:translate(-50%,-50%);opacity:0;color:#d96070;font:700 12px/14px WS;text-shadow:0 0 3px #10141a,0 0 3px #10141a}
.gold{--c:#e9c400}.red{--c:#d96070}
`;

const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Damage arrows: three ways</title><style>${kitCss()}${css}</style></head><body><main>
<h1>Damage as an arrow that stays</h1>

<h2 id="older" style="margin-top:22px">Arrows without the lane: pick one</h2>
<p>The lane now uses arrow C at thickness B. Two places still use the older spark: a combat you watch without the lane (two other players fight), and each moment of a recap. Below, three ways to tell damage there. Choose one and a case; it plays on the phone.</p>
<div class="top">
<div class="ph cbt ar"><div class="hd">
<div class="ch" data-p="ana"><div><b>Ana</b><strong>31</strong></div></div><div class="ch" data-p="beto"><div><b>Beto</b><strong>40</strong></div></div><div class="ch" data-p="caro"><div><b>Caro</b><strong>27</strong></div></div><div class="me" data-p="me"><strong>34</strong></div></div>
<div class="stg2"></div><div class="bb"><span id="strip"></span><i>All</i><i>OK</i></div><div class="frl"></div><div class="arl un"></div><div class="arl ov"></div></div>

<div class="side">
<div class="grp"><span>Without the lane: damage as</span><div id="old"><button data-v="spark">Today · the spark</button><button data-v="full">A · the arrow, whole</button><button data-v="stub">B · only its end</button></div></div>
<div class="grp"><span>On</span><div id="oldsc"><button data-v="o1">Four attackers at one player</button><button data-v="o2">A blocked attacker</button><button data-v="o3">A spell, six targets</button><button data-v="o4">A recap: two moments in a row</button></div></div>
<div class="grp"><span>Thickness of arrow C</span><div id="thin"><button data-v="today">Today’s build</button><button data-v="A">A · a little finer</button><button data-v="B">B · clearly finer</button><button data-v="C">C · hairline</button></div></div>
<div class="grp"><span>On</span><div id="thinsc"><button data-v="eight">Full lane, eight arrows</button><button data-v="six">A spell, six targets</button></div></div>
<div class="grp"><span>The arrow</span><div id="opts"><button data-v="t">Before · the line</button><button data-v="a">A · each hit</button><button data-v="b">B · one per fight</button><button data-v="c">C · in order</button></div></div>
<div class="grp"><span>The case</span><div id="scenes"><button data-v="fight">A fight</button><button data-v="pile">Damage divided</button><button data-v="list">A pile as a list</button><button data-v="spell">A spell</button><button data-v="full">A full board</button><button data-v="eight">Full lane, eight arrows</button><button data-v="six">A spell, six targets</button><button data-v="narrow">Side by side at 320</button></div></div>
<div class="grp"><span>The frame around a fight</span><div id="frames"><button data-v="none">None</button><button data-v="line">Thin line</button><button data-v="corners">Corners</button><button data-v="tray">Plate</button></div></div>
<div class="grp"><span>The blocks</span><div id="stage"><button data-v="pick">Being chosen</button><button data-v="final">Final, the blow</button></div></div>
<div class="grp"><span>Speed</span><div id="speed"><button data-v="1">Real</button><button data-v="2">Half</button><button data-v="4">Quarter</button><button class="play" id="again">Play again</button></div></div>
<div class="what" id="what"></div>
</div></div>

<div class="tw"><table>
<tr><th></th><th>What you see</th><th>Parts for one hit</th><th>Parts at most (six hits)</th><th>What moves it</th></tr>
<tr><td>Today · the spark</td><td>A faint hairline that bows, a point of light along it, a small chevron, a red number floating by the tip.</td><td>7 drawn shapes, and 2 for its number</td><td>54</td><td>The app’s own thread, every frame. It is the dearer way, and the one that stutters when the phone is busy.</td></tr>
<tr><td>A · the arrow, whole</td><td>The lane’s arrow at thickness B, from the card that hit to what it hit, one after another, each with its number on it.</td><td>5 (the lane’s 3, and 2 for the number)</td><td>30</td><td>The screen’s thread, as in the lane. Stretched, moved and faded only.</td></tr>
<tr><td>B · only its end</td><td>The last 26 points of that arrow, arriving from the side it came from, the number behind it. What did it is the card drawn larger.</td><td>5</td><td>30</td><td>The same as A.</td></tr>
</table></div>
<ul>
<li><b>What differs from the lane, and why.</b> Every arrow carries its number: in this show the cards are drawn without theirs, so the arrow has to say it. Six arrows at most, not eight, and three attackers on one player already share one arrow: here the cards stand anywhere on the table, not in columns. An arrow to a player ends at their box in the top row; there is no lane to end on. No plate or corners.</li>
<li><b>What stays as in the lane.</b> Thickness B, gold, red when it hits you or yours, 120 ms apart (90 when there are six), drawn in 200 ms, each result showing as its arrow lands.</li>
<li><b>The clock does not change.</b> A moment still takes 2,200 ms. A recap plays its moments one after another at that same length; it is not faster than live today, and none of these options changes that.</li>
<li><b>A’s weak spot</b> is “A blocked attacker”: when the two that fight stand on different boards, the arrows lie across the cards between them. They are thin and gone in two seconds, but they do cross. B never crosses anything; the price is that you read who did it from the larger card, not from a line.</li>
<li><b>Not touched by any option:</b> the picture of a whole turn summed up (it has no damage lines today), life gained, and the spell you are stopped for (that one already has the lane’s arrows).</li>
<li><b>Not proven here:</b> a real table. The app draws the cards of this show larger over the table’s own; here every card is one drawing.</li>
</ul>
<div class="pick" style="margin:14px 0 6px"><p style="color:var(--ink);margin:0"><b>My pick: A, the whole arrow.</b> One way to say damage everywhere, readable at a glance, and it costs about half of today’s spark. If the crossing in “A blocked attacker” bothers you, B is the tidy answer.</p></div>

<h2 id="finer">Arrow C, finer: thickness B is on phones</h2>
<p class="q">“on this scene they seem thick and clumsy.. can we make them a bit more thin, slim, 'fine'?”</p>
<p>You picked B; it is on phones. Kept here to compare: arrow C as it was first built, and three finer ones. Choose a thickness; it plays on the phone, on the two busy cases: a full lane with eight arrows, and a spell with six targets. Only the sizes change. The timing, the order, the colours and where each arrow starts and ends stay as you picked them.</p>
<div class="tw"><table>
<tr><th></th><th>Shaft</th><th>Head, length × width</th><th>Number</th><th>Over card art on a small phone</th></tr>
<tr><td>Today’s build</td><td>2.5 points, dark edge 1</td><td>12 × 11</td><td>11, bold, bead 18 tall</td><td>Reads surely. This is what looked thick.</td></tr>
<tr><td>A · a little finer</td><td>2, dark edge 1 at half strength</td><td>10 × 8</td><td>11, semibold, bead 16</td><td>Reads as surely as today. The change is small; you have to look for it.</td></tr>
<tr><td>B · clearly finer</td><td>1.5, dark edge half a point</td><td>9 × 7</td><td>10, semibold, bead 16</td><td>Reads. The heads still look like heads, also on the red glow of a spell’s targets.</td></tr>
<tr><td>C · hairline</td><td>1, dark edge half a point</td><td>9 × 5</td><td>10, medium, bead 15</td><td>The shafts read, the heads barely do: over art an arrow becomes a line.</td></tr>
</table></div>
<p>Cost: the same for all four. Three parts per arrow, five with a number, as built today. Nothing is added.</p>
<div class="pick" style="margin:14px 0 6px"><p style="color:var(--ink);margin:0"><b>My pick: B.</b> It is the first step that looks fine rather than “a bit less thick”, and it keeps its heads. Not proven here: a real phone. A line this thin, turned at an angle as a spell’s arrows are, can look rough on some Android screens.</p></div>

<h2>The three ways, as you first saw them</h2>
<p class="q">“make the damage animation more persistant arrouw like and less like a shooting star style”</p>
<p>Today a damage line shoots out and is gone in about a third of a second, with no head: you cannot read who hit whom. Below, the same blow drawn three ways as an arrow that stays until the moment ends. Pick an option and a case under “The arrow” and “The case”; it plays on the phone above. “Today” is there to compare.</p>

<h2>How they differ</h2>
<div class="tw"><table>
<tr><th></th><th>What you see</th><th>How long it stands</th><th>What gives way</th><th>Parts on screen</th></tr>
<tr><td>Today</td><td>A thin line with a bright tip, no head. All at once.</td><td>Seen for 645 ms, bright for about 290.</td><td></td><td>8 lines made ready, each with a colour fade drawn in it.</td></tr>
<tr><td>A · each hit</td><td>Every hit is its own arrow with a head, all at once. Yours in gold, what comes at you or yours in the harm red. Two creatures that hit each other show two arrows side by side.</td><td>Drawn in 240 ms. Stands about 1,600 ms in a combat, about 1,100 ms after a spell.</td><td>Nothing. It stands through the hold that is already there after the blow (1,350 ms in combat, 1,050 ms in the show). The clock does not change.</td><td>2 per arrow, 16 at most. Numbers add up to 8.</td></tr>
<tr><td>B · one per fight</td><td>Two creatures that hit each other share one arrow with a head at each end, growing from its middle. A hit on a player, or a hit nothing answers, has one head. Gold only.</td><td>The same as A.</td><td>Nothing. The clock does not change.</td><td>3 per fight, 2 per single hit. The fight above: 13 against A’s 16.</td></tr>
<tr><td>C · in order</td><td>A’s arrows, landing one after another: your hits left to right, then the answers. Each result (the skull, the red numbers, the life) shows as its own arrow lands.</td><td>The first about 1,600 ms; the last of eight about 800 ms. After a spell with five arrows the last stands 700 ms.</td><td>The later arrows stand less, and the last result shows up to 1,040 ms after the blow starts instead of 495 ms. The clock does not change; with six arrows after a spell the step tightens from 120 to 90 ms so it still fits.</td><td>The same as A.</td></tr>
</table></div>

<h2>When there are many</h2>
<ul>
<li><b>Eight arrows stand together</b>, the limit the lane has today. The lane keeps each fight in its own column, so eight do not cross. In B eight arrows cover eight fights; in A, four fights that hit both ways.</li>
<li><b>More than three attackers on the same player</b> share one arrow, with the total on it. It rises from her name on the lane, where those attackers already stand, so it crosses no card (“A full board”).</li>
<li><b>An arrow to a player passes behind the cards of the lane</b>, so it never lies across a blocker. Arrows between two cards are drawn above them.</li>
<li><b>Damage divided over tokens</b>: tokens that stand apart get an arrow each with its number. A pile that stays a list gets one arrow with the total.</li>
<li><b>Past eight</b>: the eight largest hits get arrows; the rest show only their result, as today.</li>
<li><b>First strike</b>: its arrows stand through its own pause (about 950 ms), then fade as the others are drawn. Not drawn on this board.</li>
</ul>

<h2>What it costs</h2>
<ul>
<li>Every part is made ready beforehand, as today’s eight lines are, and only stretched, moved and faded. Nothing is laid out again, nothing loops, and no card on the table is drawn again.</li>
<li>While an arrow stands, nothing moves: standing costs nothing. They all leave by fading the one layer that holds them.</li>
<li>The parts are plain coloured shapes. Today’s lines each carry a colour fade, which is the dearer thing to draw; the arrows drop it.</li>
<li>The cost follows the number of arrows (eight at most), not the number of creatures on the board.</li>
<li>One empty layer is added under the lane’s cards, for the arrows that pass behind them.</li>
</ul>

<h2>A frame around each fight</h2>
<p class="q">“we can try to do a design on the blocking .. like a thin frame line encapsulating the attacking with it or its blocking creatures”</p>
<p>A try-out, on the same phone: choose a frame beside the arrow, and “Being chosen” or “Final” for the blocks. The frame says who fights whom, from the moment a blocker steps in. The arrow says who hurt whom, only at the blow. So they never say the same thing at the same time.</p>
<div class="tw"><table>
<tr><th></th><th>What you see</th><th>Parts on a full board</th></tr>
<tr><td>None</td><td>Today: a blocker stands above its attacker in the same column, and nothing else joins them.</td><td>0</td></tr>
<tr><td>Thin line</td><td>One hairline in gold, half strength, rounded, around the attacker and everything that blocks it.</td><td>1 per blocked fight: 8 for eight fights.</td></tr>
<tr><td>Corners</td><td>Only the four corners of that same frame.</td><td>4 per blocked fight: 32 for eight fights.</td></tr>
<tr><td>Plate</td><td>No line: a slightly lighter surface behind the fight.</td><td>1 per blocked fight, but a filled area costs more to blend than a hairline.</td></tr>
</table></div>
<ul>
<li><b>One blocker</b>: the frame holds the column (“A fight”). <b>Several blockers</b>: it widens to hold them all (“Damage divided”, and the second fight in “Side by side at 320”).</li>
<li><b>A pile of tokens</b>: standing apart, the frame holds each token; as a list, it holds the one pile card (“A pile as a list”).</li>
<li><b>An unblocked attacker has no frame.</b> A frame around one card is a selection ring: it says nothing about a fight, and its absence is the fastest way to see who got through.</li>
<li><b>Being chosen or final</b>: the same frame at half its strength while blocks are still being chosen, full once they are final. Only its opacity changes.</li>
<li><b>When a creature in it dies</b>: nothing happens to the frame. It keeps holding the dimmed card until the lane closes, and leaves with the arrows. Nothing shrinks or moves.</li>
<li><b>Cost</b>: the frame does not move. It is sized once when a blocker steps in or out (one shape laid out once, not on every frame of motion), fades in 200 ms, and leaves with the one layer the arrows leave with.</li>
<li><b>With the arrows</b>: B’s one arrow sits inside the frame and the two read as one thing. A’s two arrows inside a frame are three lines for one fight, and that starts to crowd.</li>
<li><b>Not proven here</b>: how a 1 point line looks on a real screen; the real spacing at 320: here the frames of neighbouring fights stand 2 points apart, and the app shrinks the lane’s cards where this page does not; the frame while a blocker is being dragged.</li>
</ul>
<div class="pick"><p style="color:var(--ink);margin:0"><b>My pick: the thin line, with arrow B.</b> Honestly, for one attacker and one blocker the lane already reads without it: they stand face to face in one column. The frame earns its place with several blockers on one attacker and on a narrow phone, where columns sit close and it is no longer obvious which blocker belongs to whom. It costs one still shape per fight. Corners cost four times as much and look busy when eight fights stand in a row; the plate is quiet, but it is a filled block where you asked for a line, and it is the dearest of the three to draw. If you would rather add nothing, “None” is a fair answer.</p></div>

<h2>My pick for the arrow</h2>
<div class="pick"><p style="color:var(--ink);margin:0"><b>B, one arrow per fight.</b> A fight is one fact, “these two hit each other”, and B says it with one line; the red numbers and the skull already say how it ended for each. It has the fewest lines on a full board, one colour, and nothing arrives later than today. A is the most literal but doubles the lines and adds red to the gold. C reads like a story but makes every result wait, and you asked for an app that answers fast.</p></div>

<h2>What this page cannot tell you</h2>
<ul>
<li>It is a web page drawn like the table, not the app. Whether a phone keeps every frame while eight arrows grow cannot be seen here; it gets measured on the build.</li>
<li>How a line 2.5 points thick, turned at an angle, looks on a real screen. On some Android phones a thin turned shape has rough edges.</li>
<li>Whether the arrow is firm enough at arm’s length. The thickness is one number and can change after you see it on your phone.</li>
<li>Boards laid out in ways not drawn here, Spanish, first strike, and a watcher’s view.</li>
</ul>
</main><script>
const HTML=${JSON.stringify(HTML)},SMALL=${JSON.stringify(SMALL)},SPELL=${JSON.stringify(SPELL)};
${fs.readFileSync(new URL('arrows-run.js', import.meta.url), 'utf8')}
</script></body></html>`;
fs.writeFileSync(new URL('../arrows.html', import.meta.url), page);
console.log('wrote arrows.html', (page.length / 1024).toFixed(0), 'KB');
