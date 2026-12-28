/**
 * The second person, once for the whole app. Alone at the table the player's name is "You" ("Tú" in Spanish), and what the engine and the
 * phone say puts players' names into sentences: "You casts", "until You's next turn", "la biblioteca de Tú". These two put such a sentence right,
 * the verb and the possessive too. Every note of the engine goes through `toYou` as it leaves (rules/engine/live.ts), what the phone draws of the
 * engine's words again (`plainWords`), and every translated line with a player's name in it through the one of its language (`tw`).
 * What a card quotes, a card whose name begins with the word, and "You: …" in front of a question stay as they are.
 */
const SELF = '(?<![\\p{L}\\p{N}])(?:You|Tú)(?![\\p{L}\\p{N}])';
export const NAMED_YOU = new RegExp(SELF, 'u');

const IRREGULAR: Record<string, string> = { has: 'have', is: 'are', was: 'were', does: 'do', "doesn't": "don't", "isn't": "aren't", "hasn't": "haven't", "wasn't": "weren't" };
/** Words after a name that end like a verb and are none. */
const NO_VERB = /^(?:this|as|unless|always|plus|minus|less|versus|yours)$/;
/** "Casts" → "cast": the verb as it goes with "you". */
const second = (v: string) => IRREGULAR[v] ?? (/[^s]s$/.test(v) && !NO_VERB.test(v) ? v.replace(/ies$/, 'y').replace(/(ss|sh|ch|x|zz|o)es$/, '$1').replace(/([^s])s$/, '$1') : v);
/** What a player does, for the second verb of a sentence about them: "You draw a card and lose 1 life". */
const DOES = 'draws|discards|sacrifices|pays|loses|gains|puts|reveals|exiles|shuffles|mills|returns|taps|untaps|casts|plays|chooses|searches|creates|gets|takes|keeps|controls';
/** In front of the name it is spoken to or of, not the one who does it. */
const OBJECT = /\b(?:to|by|of|from|than|for|with|against|between|on|at|attacks?|targets?|blocks?)(?: [^,;:.]+ (?:and|or))? $/i;
const cap = (before: string, w: string) => (/(^|[:;.?!] |— |· )$/.test(before) ? w[0].toUpperCase() + w.slice(1) : w);
const outsideQuotes = (line: string, f: (part: string, before: string) => string) => line.split(/(“[^”]*”|"[^"]*"|«[^»]*»)/).map((part, k, all) => (k % 2 ? part : f(part, all.slice(0, k).join('')))).join('');

/** An English sentence with a player called "You" in it. */
export function toYou(line: string): string {
  if (!NAMED_YOU.test(line)) return line;
  const name = new RegExp(`${SELF}(?:('s)(?! \\p{Lu}\\p{L}* (?:turn|hand))|(?!['’:])(?! \\p{Lu}))( and permanents they control\\b| [\\p{Ll}][\\p{L}']*)?`, 'gu');
  return outsideQuotes(line, (part, early) => {
    /** Where a sentence about "you" as the one who does something begins. */
    const about: number[] = [];
    let out = '', at = 0;
    for (const m of part.matchAll(name)) {
      const before = early + part.slice(0, m.index), [all, s, next] = m;
      out += part.slice(at, m.index); at = m.index! + all.length;
      const object = OBJECT.test(before);
      if (!s && !object && next) about.push(out.length);
      out += cap(before, s ? 'your' : 'you') + (!next ? '' : / they control$/.test(next) ? ' and permanents you control' : s || object ? next : ` ${second(next.slice(1))}`);
    }
    out += part.slice(at);
    for (const from of about.reverse()) {
      // To the end of that sentence, what is said of "they" is said of "you" (never "their owner's": that is the cards').
      const rest = /^(?:(?!; |\. | — |\? ).)*/su.exec(out.slice(from))![0];
      const yours = rest.replace(/\btheir (?!owners?\b|controllers?\b)/g, 'your ').replace(/\bthey control\b/g, 'you control').replace(/\bthey own left with them\b/, 'you own left with you').replace(/\bthey (?=could\b|paid\b|can\b|may\b|have\b|chose\b)/g, 'you ').replace(/\bthemselves\b/g, 'yourself')
        .replace(new RegExp(`(, then|,? and|,? or) (${DOES})\\b`, 'g'), (_, and: string, v: string) => `${and} ${second(v)}`);
      out = out.slice(0, from) + yours + out.slice(from + rest.length);
    }
    return out;
  });
}

/** "Ana's", "your": whose, in the middle of a sentence. */
export const whoseName = (name: string): string => (/^(?:You|Tú)$/.test(name) ? 'your' : `${name}'s`);

const VERBO: Record<string, string> = { es: 'eres', ha: 'has', va: 'vas', está: 'estás', dio: 'diste', puede: 'puedes', lanzó: 'lanzaste', molió: 'moliste', entró: 'entraste', 'añadió': 'añadiste' };
/** "Salta" → "saltas", "reveló" → "revelaste". */
const segunda = (v: string) => VERBO[v] ?? (/ó$/.test(v) ? (/ió$/.test(v) ? v.replace(/ió$/, 'iste') : v.replace(/ó$/, 'aste')) : /[ae]$/.test(v) ? `${v}s` : v);
/** Nouns said of a player that are more than one word. */
const NOMBRE = '[\\p{Ll}]+(?: (?:de|del) (?!Tú|You)(?:la )?[\\p{Ll}]+)?(?: \\d)?';

/** A Spanish sentence with a player called "Tú" in it. */
export function aTi(line: string): string {
  if (!NAMED_YOU.test(line)) return line;
  return outsideQuotes(line, (part, early) => part
    .replace(new RegExp(`(^|[^\\p{L}])([Ee]l|[Ll]a|[Ll]os|[Ll]as) (${NOMBRE}) de ${SELF}`, 'gu'), (_, b: string, art: string, what: string) => `${b}${/^[A-Z]/.test(art) ? 'T' : 't'}u${/s$/.test(art) ? 's' : ''} ${what}`)
    // "Turno de Tú", "Turno 6 de Tú", "Comandante de Tú": the noun with nothing in front of it.
    .replace(new RegExp(`(^|[:·,.] |[¿¡(])(\\p{L}[\\p{Ll}]+)((?: de [\\p{Ll}]+)*(?: \\d+)?) de ${SELF}`, 'gu'), (_, b: string, n: string, more: string) => `${b}${/^\p{Lu}/u.test(n) ? 'T' : 't'}u${/s$/.test(n) ? 's' : ''} ${n[0].toLowerCase()}${n.slice(1)}${more}`)
    .replace(new RegExp(`(no (?:son|es)) de ${SELF}`, 'gu'), (_, no: string) => `${no} ${/son/.test(no) ? 'tuyos' : 'tuyo'}`)
    .replace(new RegExp(`(^|[^\\p{L}])([Aa]|[Dd]e|[Pp]ara|[Pp]or|[Cc]ontra|[Ss]obre|[Hh]acia) ${SELF}`, 'gu'), (_, b: string, p: string) => `${b}${p} ti`)
    // The one who does it: "Tú se salta" → "te saltas", "Tú no tiene" → "no tienes".
    .replace(new RegExp(`${SELF}(?!:)( no)?( se)? ([\\p{Ll}]+)`, 'gu'), (all, no: string | undefined, se: string | undefined, v: string, at: number, whole: string) => {
      const w = segunda(v);
      return w === v && !se ? all.replace(/^You/, 'Tú') : cap(early + whole.slice(0, at) || '', `${no ? 'no ' : ''}${se ? 'te ' : ''}${w}`);
    })
    // "¿A qué atacante bloquea Tú?": after its verb.
    .replace(new RegExp(`([\\p{Ll}]+) ${SELF}(?=[?.,;)]|$)`, 'gu'), (all, v: string) => (segunda(v) === v || /^(?:toca|carta|mesa)$/.test(v) ? all : segunda(v)))
    .replace(/\bA ti no se le pueden\b/g, 'No se te pueden'));
}
