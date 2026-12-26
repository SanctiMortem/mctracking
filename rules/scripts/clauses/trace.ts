/**
 * What a player would see of one card: the census's scenarios that prove it (rules/scripts/census/lab.ts), with each action
 * of it, the questions and what they offer, the answers, the log lines and the notes. For the dossiers of the clause pass.
 */
import { logTextFor } from '@/game/logText';
import { apply } from '@/game/core';
import type { TableEvent, TableState } from '@/game/types';
import type { RulesAction } from '../../engine/live';
import { snapshotOf } from '../../engine/live';
import type { Question } from '../../stack/resolve';
import { labWatch, runCard, type CensusCard, type Lab } from '../census/lab';

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

function offered(q: Question, name: (id: string) => string): string {
  const names = (ids: string[]) => { const by = new Map<string, number>(); for (const i of ids) by.set(name(i), (by.get(name(i)) ?? 0) + 1); return cut([...by].map(([n, k]) => (k > 1 ? `${k}×${n}` : n)).join(', '), 260); };
  switch (q.kind) {
    case 'choose_objects': return ` [${names(q.among)}] pick ${q.min}-${q.max}${q.total ? ` total ${JSON.stringify(q.total)}` : ''}${q.distinct ? ` distinct` : ''}`;
    case 'search': return ` [${names(q.among)}] up to ${q.max} → ${q.to}${q.restTo ? `, rest ${q.restTo}` : ''}`;
    case 'choose_option': return ` {${cut(q.options.join(' | '), 300)}}`;
    case 'choose_modes': return ` {${q.options.map((o, i) => `${i}: ${o}${q.unavailable?.[i] ? ` (off: ${q.unavailable[i]})` : ''}`).join(' | ')}} ${q.min}-${q.max}${q.repeat ? ' repeat' : ''}`;
    case 'order_items': return ` {${q.items.map((i) => i.label).join(' | ')}}`;
    case 'order_library': return ` [${names(q.cards)}] away: ${q.away}`;
    case 'dig': return ` [${names(q.cards)}] fit [${names(q.fit)}] ${q.min}-${q.max} → ${q.to}, rest ${q.rest}${q.reveal ? ', shown to all' : ''}`;
    case 'divide': return ` ${q.total} among {${q.parts.map((p) => p.label).join(' | ')}}`;
    case 'pay': return ` costs ${q.costs}`;
    case 'number': return q.max !== undefined ? ` max ${q.max}` : '';
    default: return '';
  }
}

/** The lines of one card's run. `route`: the scenarios that proved it (coverage.json). */
export function traceOf(card: CensusCard, route?: string[]): string[] {
  const out: string[] = [], names = new Set([card.def.name, ...card.def.name.split(' // '), ...(card.def.faces ?? []).map((f) => f.name)]);
  let where = '', asked = '';
  const mine = (t: TableState) => !!snapshotOf(t)?.stack.items.some((i) => [...names].some((n) => i.source.name.startsWith(n)));
  labWatch.step = (lab: Lab, before: TableState, a: RulesAction, events: TableEvent[], error?: string) => {
    const name = (iid: string) => { const m = iid.match(/^p(\d)$/); return m ? lab.t.players[Number(m[1])].name : `${before.defs[(before.cards[iid] ?? lab.t.cards[iid])?.defId ?? '']?.name ?? lab.t.defs[lab.t.cards[iid]?.defId ?? '']?.name ?? iid}${(lab.t.cards[iid] ?? before.cards[iid]) ? ['', "(Opp's)", "(Cara's)"][(lab.t.cards[iid] ?? before.cards[iid]).controller] : ''}`; };
    const own = 'iid' in a && typeof a.iid === 'string' && [before, lab.t].some((t) => names.has(t.defs[t.cards[a.iid as string]?.defId ?? '']?.name ?? ''));
    if (!own && !mine(before) && !mine(lab.t)) return;
    if (where !== lab.where) { where = lab.where; out.push(`-- ${where}`); asked = ''; }
    if (a.kind === 'answer') { const v = a.answer as unknown; out.push(`  > ${lab.t.players[a.seat].name} answers ${cut(Array.isArray(v) ? `[${v.map((x) => name(String(x))).join(', ')}]` : typeof v === 'object' ? JSON.stringify(v).replace(/c\d+/g, (m) => name(m)) : String(v), 160)}`); }
    else if (a.kind !== 'pass') out.push(`  > ${a.kind}${'index' in a ? ` ${'face' in a ? a.face ?? 0 : 0}.${a.index}` : ''}${'x' in a && a.x ? ` x=${a.x}` : ''}`);
    if (error) { out.push(`  REFUSED ${error}`); return; }
    let t = before;
    for (const e of events) { const next = apply(t, e); if (!['rules', 'step', 'tap'].includes(e.type) || (e.type === 'tap' && !/Lab Field|Forest|Island/.test(e.iids.map((x) => name(x)).join()))) { let l = ''; try { l = logTextFor(t, next, e, 0); } catch { l = e.type; } if (l) out.push(`  log ${cut(l, 220)}`); } t = next; }
    const s = snapshotOf(lab.t), old = new Set(snapshotOf(before)?.recent ?? []);
    for (const n of s?.recent ?? []) if (!old.has(n)) out.push(`  note ${cut(n, 220)}`);
    const was = new Set(snapshotOf(before)?.stack.items.map((i) => i.id) ?? []);
    for (const i of s?.stack.items ?? []) if (!was.has(i.id) && [...names].some((n) => i.source.name.startsWith(n)) && i.kind !== 'spell') out.push(`  stack: ${cut(i.text ?? '', 260)}`);
    const q = s?.pending ? s.private[String(s.pending.seat)]?.question : undefined;
    if (q) { const l = `  ? ${lab.t.players[s!.pending!.seat].name} (${q.kind}): ${cut(q.text, 260)}${offered(q, name)}`; if (l !== asked) out.push(l); asked = l; } else asked = '';
  };
  try { runCard(card, route?.length ? route : undefined); } catch (e) { out.push(`THE LAB FAILED: ${(e as Error).message}`); } finally { labWatch.step = undefined; }
  // The same step tried again in another scenario says nothing new.
  const seen = new Set<string>(), blocks: string[][] = [];
  for (const l of out) { if (l.startsWith('--')) blocks.push([l]); else blocks[blocks.length - 1]?.push(l); }
  return blocks.filter((b) => { const k = b.slice(1).join('\n'); if (b.length < 2 || seen.has(k)) return false; seen.add(k); return true; }).flat();
}
