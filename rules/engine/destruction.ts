/**
 * What replaces a destruction (614.8), all of it in one place: a regeneration shield (701.19), umbra armor (702.89a), a
 * shield counter (122.1c). Each destruction is replaced by one of them; when several could, the permanent's controller
 * says which (616.1). A permanent destroyed instead of another may have something of its own that replaces that.
 */
import { publicName } from '@/game/faceDown';
import type { TableEvent } from '@/game/types';
import { askKey, type Ask } from '../stack/ask';
import type { Answer, Question } from '../stack/resolve';
import { carryMarks } from '../stack/parts';
import type { OverlayEvent } from '../state/overlay';
import { permanentCant } from './restrictions';
import { armorsOf, type BehaviourOf, type EngineView } from './run';

type Move = Extract<TableEvent, { type: 'move' }>;
interface Way { label: string; ask: Ask; use: () => void; /** What a table with nobody to ask is told of it. */ words: string }

export function replaceDestruction(events: TableEvent[], view: EngineView, notes: string[], behaviourOf: BehaviourOf, choose?: (q: Question) => Answer): { events: TableEvent[]; overlayEvents: OverlayEvent[] } {
  const overlayEvents: OverlayEvent[] = [];
  if (!events.some((e) => e.type === 'move' && e.destroy)) return { events, overlayEvents };
  const { table } = view;
  const name = (iid: string) => publicName(table, iid);
  const regen = new Map<string, number>();
  for (const x of view.overlay.effects ?? []) if (x.kind === 'regen') regen.set(x.iid, (regen.get(x.iid) ?? 0) + 1);
  const armorOf = armorsOf(view, behaviourOf);
  const onField = new Set(table.players.flatMap((p) => p.zones.battlefield));
  /** Shield counters used here, the Auras destroyed instead of something, and all that these events destroy themselves. */
  const spent = new Map<string, number>(), going = new Set<string>(), hit = new Set(events.flatMap((e) => (e.type === 'move' && e.destroy ? e.iids : [])));
  const out: TableEvent[] = [];

  const destroy = (e: Move, byEffect: boolean) => {
    const rest: string[] = [], instead: (() => void)[] = [];
    for (const iid of e.iids) {
      const c = table.cards[iid];
      if (!c || !onField.has(iid)) { rest.push(iid); continue; }
      const ways: Way[] = [];
      if (!e.noRegen && (regen.get(iid) ?? 0) > 0 && !permanentCant(view, behaviourOf, iid, ['be_regenerated'])) ways.push({
        label: `Regenerate ${name(iid)} (tapped, out of combat)`, ask: askKey('opt.regenerate', { card: name(iid) }), words: 'its regeneration shield',
        use: () => {
          regen.set(iid, regen.get(iid)! - 1);
          if (!c.tapped) out.push({ type: 'tap', seat: c.controller, iids: [iid], tapped: true });
          overlayEvents.push({ type: 'regen_used', iid }, { type: 'heal', iid }, { type: 'leave_combat', iids: [iid] });
          notes.push(`${name(iid)} regenerated: tapped, its damage removed, out of combat (701.19)`);
        },
      });
      // (An Aura the same effect destroys saves its creature all the same: it is destroyed once, for both reasons.)
      for (const armor of armorOf(iid).filter((x) => !going.has(x))) ways.push({
        label: `${name(armor)} is destroyed instead (umbra armor)`, ask: askKey('opt.umbra', { card: name(armor) }), words: `${name(armor)} (umbra armor)`,
        use: () => {
          going.add(armor);
          overlayEvents.push({ type: 'heal', iid });
          notes.push(`${name(armor)} was destroyed instead of ${name(iid)}, and its damage was removed (umbra armor, 702.89a)`);
          if (!hit.has(armor)) destroy({ type: 'move', seat: table.cards[armor].owner, iids: [armor], to: 'graveyard', destroy: true, ...(e.destroyBy !== undefined ? { destroyBy: e.destroyBy } : {}) }, true);
        },
      });
      // 122.1c: only a destruction an effect does, not lethal damage's (704.5g).
      if (byEffect && (c.counters.shield ?? 0) > (spent.get(iid) ?? 0)) ways.push({
        label: 'Remove a shield counter', ask: askKey('opt.shieldCounter'), words: 'a shield counter',
        use: () => {
          spent.set(iid, (spent.get(iid) ?? 0) + 1);
          out.push({ type: 'counter', seat: c.controller, iid, kind: 'shield', delta: -1 });
          notes.push(`${name(iid)}: a shield counter was removed instead of destroying it (122.1c)`);
        },
      });
      if (!ways.length) { rest.push(iid); continue; }
      let k = 0;
      if (new Set(ways.map((w) => w.label)).size > 1) {
        const who = table.players[c.controller]?.name;
        const a = choose?.({ kind: 'choose_option', seat: c.controller, options: ways.map((w) => w.label), optionAsks: ways.map((w) => w.ask), text: `${who}: ${name(iid)} would be destroyed — several effects replace that; which applies? (616.1)`, ask: askKey('destroyedInstead', { card: name(iid) }) });
        if (typeof a === 'number' && ways[a]) k = a;
        else notes.push(`${name(iid)} would be destroyed: ${ways[0].words} was used; ${who} could have chosen ${ways.slice(1).map((w) => w.words).join(' or ')} instead (616.1)`);
      }
      instead.push(ways[k].use);
    }
    if (rest.length === e.iids.length) out.push(e);
    else if (rest.length) out.push({ ...e, iids: rest, ...(e.positions ? { positions: rest.map((iid) => e.positions![e.iids.indexOf(iid)] ?? null) } : {}) });
    // (Each is one event with the destruction it replaces: rules/stack/parts.ts.)
    for (const use of instead) { const from = out.length; use(); carryMarks(e, out.slice(from)); }
  };
  for (const e of events) {
    // (`destroyBy`: whose spell or ability does it; the state-based actions that destroy have none.)
    if (e.type === 'move' && e.destroy) destroy(e, e.destroyBy !== undefined); else out.push(e);
  }
  return { events: out, overlayEvents };
}
