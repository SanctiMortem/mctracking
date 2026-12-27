/**
 * The words of the deck cards' records, without playing them: every choice an ability asks for has something later that
 * speaks of its answer (so the question can say what it decides), and every duration is in the sentence.
 */
import { deckCards, writtenFaces } from '../../../rules/scripts/clauses/dossier';
import type { Ability, Effect } from '../../../rules/behaviour/types';
import { DURATION_WORDS, lastsWords, playWords } from '../../../rules/stack/durations';
import { follows, givesOf, readersOf, type Frame } from '../../../rules/stack/follows';
import { effectsWords } from '../../../rules/stack/words';

/** Every list of effects of an ability, with the lists it is inside of. */
function* walked(effects: Effect[], up: Frame[] = [], of?: Effect): Generator<{ e: Effect; frames: Frame[] }> {
  for (const [at, e] of effects.entries()) {
    const frames = [...up, { effects, at, ...(of ? { of } : {}) }];
    yield { e, frames };
    for (const k of ['effects', 'then', 'else', 'ifDo', 'ifNot'] as const) {
      const inner = (e as unknown as Record<string, unknown>)[k];
      if (Array.isArray(inner) && inner.every((x) => x && typeof x === 'object' && 'kind' in x)) yield* walked(inner as Effect[], frames, e);
    }
  }
}
const lists = (a: Ability): Effect[][] => ('effects' in a && Array.isArray(a.effects) ? [a.effects as Effect[]] : []);

it('a chosen number, value or object is spoken of later: the question says by what (608.2c)', () => {
  const mute: string[] = [];
  let n = 0;
  for (const c of deckCards()) for (const f of writtenFaces(c)) for (const a of f.abilities) for (const l of lists(a)) for (const { e, frames } of walked(l)) {
    if (e.kind !== 'choose') continue;
    n++;
    const kind = e.choice === 'number' ? 'number' : e.choice === 'object' || e.choice === 'player' || e.choice === 'opponent' ? 'choose_objects' : 'choose_option';
    const gives = givesOf(e, { kind, ...(e.choice === 'player' || e.choice === 'opponent' ? { among: ['p0'] } : {}) } as never);
    if (!follows(frames, gives).length && !readersOf(f.abilities, gives).length) mute.push(`${c.def.name}: ${JSON.stringify(e)}`);
  }
  expect(n).toBeGreaterThan(10);
  expect(mute).toEqual([]);
});

it('every duration has its words, and the sentence of every effect that lasts holds them (611.2a)', () => {
  const missing: string[] = [];
  for (const c of deckCards()) for (const f of writtenFaces(c)) for (const a of f.abilities) for (const l of lists(a)) for (const { e } of walked(l)) {
    const d = (e as { duration?: string; until?: unknown }).duration ?? (typeof (e as { until?: unknown }).until === 'string' ? (e as { until: string }).until : undefined);
    if (!d || d === 'permanent' || !(d in DURATION_WORDS)) continue;
    const words = effectsWords([e]);
    // ("It doesn't untap during its controller's next untap step" says its duration by itself.)
    if (![lastsWords(d).trim(), playWords(d).trim(), ...(d === 'until_controllers_next_untap' ? ["during its controller's next untap step"] : []), 'now'].some((w) => w && words.includes(w))) missing.push(`${c.def.name} (${e.kind}, ${d}): ${words}`);
  }
  expect(missing).toEqual([]);
});
