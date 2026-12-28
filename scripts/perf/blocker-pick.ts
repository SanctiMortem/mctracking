/**
 * What one blocker picked costs before anything is drawn: the engine's own block declaration and damage plan for the
 * picks so far (components/table/blockCount.ts, once per pick), and once per block question what is coming unblocked.
 * Three players with 14 creatures and 5 lands each; 2 to 14 attackers. Processor ms, the middle of 15.
 *
 *   npx tsx scripts/perf/blocker-pick.ts [--jitless]
 */
import type { RulesAction, RulesSnapshot } from '../../rules/engine/live';
import { runBundled } from './bundled';

const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
async function measure() {
  const { JudgeTable } = await import('../../__tests__/unit/rules/judgeSimTable');
  const { blockComing, blockCount } = await import('../../components/table/blockCount');
  const ME = 1, names = Array.from({ length: 14 }, (_, k) => `Beast ${k}`);
  const cards = Object.fromEntries(names.map((n): [string, [string, string, [string, string], string]] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']]));
  for (const attackers of [2, 6, 14]) {
    const t = new JudgeTable(cards, [0, 1, 2].map(() => ({ battlefield: [...names, 'Forest', 'Forest', 'Forest', 'Island', 'Island'] })));
    const snap = () => t.t.rules as unknown as RulesSnapshot;
    const beasts = (seat: number) => t.t.players[seat].zones.battlefield.filter((id) => /Beast/.test(t.t.defs[t.t.cards[id].defId].name));
    const act = (seat: number, action: unknown) => { t.engine.handle(seat, { kind: 'rules', action: action as RulesAction }); };
    act(0, { kind: 'advance', seat: 0, attackers: beasts(0).slice(0, attackers).map((iid) => ({ iid, defender: ME })) });
    for (let i = 0; i < 12 && !(snap().pending?.seat === ME && snap().pending?.kind === 'combat'); i++) {
      const q = snap().pending;
      if (q) act(q.seat, { kind: 'answer', seat: q.seat, answer: [] }); else act(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    }
    const combat = snap().overlay.combat;
    if (snap().pending?.kind !== 'combat' || combat?.attackers.length !== attackers) throw new Error(`no block question with ${attackers} attackers`);
    const took: Record<string, number[]> = {};
    for (let k = 0; k < 22; k++) {
      // (Another object each time, as after any message: nothing kept from the last round helps.)
      const state = { ...t.t }, overlay = { ...snap().overlay }, of = t.catalog.behaviourOf;
      const timed = <T>(name: string, f: () => T): T => { const a = cpu(), r = f(); (took[name] ??= []).push(cpu() - a); return r; };
      const coming = timed('the question comes', () => blockComing(state, overlay, of, ME));
      if (coming?.coming !== attackers * 2) throw new Error(`coming ${coming?.coming}`);
      for (const n of [1, attackers]) {
        const pairs = new Map(beasts(ME).slice(0, n).map((b, i) => [b, [combat.attackers[i].iid]]));
        const c = timed(n === 1 ? 'the first blocker' : 'the last, all blocked', () => blockCount(state, overlay, of, pairs, ME, coming));
        if (c?.through !== (attackers - n) * 2) throw new Error(`through ${c?.through}`);
      }
    }
    console.log(`${attackers} attackers: ${Object.entries(took).map(([k, v]) => `${k} ${v.slice(v.length - 15).sort((a, b) => a - b)[7].toFixed(1)}`).join(', ')}`);
  }
  process.exit(0);
}

runBundled(__filename, measure);
