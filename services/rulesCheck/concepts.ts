/**
 * Which rules define the ideas players argue about, in the words players use (EN and ES).
 *
 * A debate is almost never named by a rule: "does the discount lower the life I pay?" is settled by
 * what mana value is (202.3) and what a reduction touches (118.7, 118.9). So each idea brings the
 * rules that define it, whatever the word search finds. Numbers and our own words only: the text is
 * read from the downloaded rules at run time (docs/ROAST_ACCURACY_DEC24.md §11).
 *
 * `rules`     "202.3" is that rule alone, "202.3*" also its sub-rules. Checked against the local
 *             rules with `npx tsx rules/scripts/cr.ts <rule>`; a number an edition drops finds nothing.
 * `glossary`  entries of the rules glossary; the rules they point at come too. Used for keywords and
 *             keyword actions, whose numbers move between editions.
 * `says`      matched on lower-case text without accents.
 * `cards`     card text that makes a card a candidate when nobody named it ("something gives me a discount").
 *
 * Pure; shared by the phone (which reads the debate) and the lookup route (which gets only the ids).
 */
export interface Concept {
  says: RegExp;
  rules: string[];
  glossary?: string[];
  cards?: RegExp;
}

const kw = (says: RegExp, ...glossary: string[]): Concept => ({ says, rules: [], glossary });

export const CONCEPTS = {
  // ── Costs and numbers ──
  mana_value: {
    says: /mana value|converted (mana )?cost|\bcmc\b|\bmv\b|valor de mana|cos[t]?[eo] (de mana )?convertido|printed (cost|value)|(costo|coste|valor) impreso/,
    rules: ['202.3*', '202.1', '118.8d', '118.9c', '118.7'],
    glossary: ['mana value'],
    cards: /mana value/,
  },
  cost_reduction: {
    says: /discount|cheaper|costs? .{0,25}\bless\b|cost reduc|reduc\w* .{0,20}cost|less to cast|descuento|cuestan? .{0,25}menos|mas barat|rebaja|reduc\w* .{0,20}cost[oe]|abarat/,
    rules: ['601.2f', '118.7*', '118.9d', '118.9c', '118.8d', '202.3', '602.2b'],
    cards: /costs? (up to )?\{[^}]+\}(\{[^}]+\})* less|costs? .{0,40}less to (cast|activate)|reduce .{0,30}cost/,
  },
  pay_life: {
    says: /pay\w* .{0,25}(\blife\b|with life)|\blife\b .{0,20}(payment|instead of mana)|\blife\b .{0,15}\bpa(y|ys|id)\b|\bvida .{0,15}\bpag|pag\w* .{0,30}\bvidas?\b|(costo|coste) .{0,15}\bvida/,
    rules: ['119.4', '118.3b', '118.3', '119.4b', '118.9', '118.9d', '202.3'],
    cards: /pay (\w+ )?life equal|pays? (\{?x\}?|any amount of|\d+|that much) life|loses? life equal|lose life equal/,
  },
  lose_life: {
    says: /los(e|es|ing|t) .{0,20}\blife\b|life loss|pierd\w* .{0,20}\bvidas?\b|perd\w* .{0,20}\bvidas?\b/,
    rules: ['119.3', '118.3b', '119.2', '120.3a', '119.6'],
    cards: /loses? life equal/,
  },
  alternative_cost: {
    says: /without paying|for free|alternative cost|rather than pay|instead of (paying )?(its|the) (mana )?cost|sin pagar|\bgratis\b|cost[oe] alternativo|en (vez|lugar) de pagar|equal to its mana cost|igual a su cost/,
    rules: ['118.9*', '601.2f', '601.2b', '202.3', '107.3b'],
    glossary: ['alternative cost'],
  },
  additional_cost: {
    says: /additional cost|extra cost|cost[oe] adicional/,
    rules: ['118.8*', '601.2f', '601.2b'],
    glossary: ['additional cost'],
  },
  kicker: { says: /kick(er|ed)|estimulo/, rules: ['118.8*'], glossary: ['kicker, kicked'] },
  mana_payment: {
    says: /\bdelve\b|convoke|improvise|affinity|excavar|convocar|afinidad|phyrexian|pirexian/,
    rules: ['601.2f', '601.2h', '118.7', '202.3g', '202.3'],
    glossary: ['delve', 'convoke', 'improvise', 'affinity', 'phyrexian mana symbol'],
  },
  x_value: {
    says: /\bx\b/,
    rules: ['202.3e', '107.3a', '107.3b', '107.3g', '107.3h', '107.3i', '107.3m', '707.10'],
  },
  mana_ability: {
    says: /mana abilit|habilidad\w* de mana|tap\w* .{0,15}for mana|girar .{0,20}mana/,
    rules: ['605.1*', '605.3*', '106.4'],
    glossary: ['mana ability'],
  },
  // ── Commander ──
  commander_tax: {
    says: /commander tax|\btax\b|impuesto|\btasa\b|cost\w* .{0,20}(command zone)/,
    rules: ['903.8', '118.8d', '118.8', '202.3', '601.2f'],
  },
  commander_zone: {
    says: /command zone|zona de (mando|comandante)|command\w* .{0,40}(dies|died|exile|hand|library|graveyard)|comandante .{0,40}(muer|muri|exili|mano|biblioteca|cementerio)/,
    rules: ['903.9*', '704.6d', '903.8', '903.3'],
  },
  commander_damage: {
    says: /commander damage|21 (combat )?damage|dano de comandante|21 (puntos )?de dano/,
    rules: ['903.10*', '704.6c', '903.3', '120.3'],
  },
  color_identity: { says: /color identity|identidad de color/, rules: ['903.4*', '903.5c'], glossary: ['color identity'] },
  mulligan: { says: /mulligan|mulligans?|opening hand|mano inicial/, rules: ['103.5*'], glossary: ['mulligan'] },
  // ── Timing ──
  priority_stack: {
    says: /priorit|\bstack\b|\bpila\b|respond|in response|respuesta|contestar|resolv|resuel/,
    rules: ['117.3*', '117.4', '117.7', '405.5', '601.2i', '602.2b', '608.2b'],
    glossary: ['stack', 'priority'],
  },
  already_resolved: {
    says: /(already|had|has|ya|habia|estaba) .{0,20}(resolv|resuel)|resolv\w* (ya|already|yet)|(after|once|despues de que|cuando ya) .{0,20}(resolv|resuel)|still .{0,20}\bstack\b|(en|seguia en) (la|el) (pila|stack)|too late|(muy|demasiado) tarde|ya no (podia|puede|se podia)|contrarrest|\bcounter(ed|spell)\b|\bcounters? (it|the|that|his|her|their|my)\b/,
    rules: ['405.1', '405.5', '608.1', '608.2n', '117.3b', '117.3d', '117.4', '601.2a'],
    glossary: ['counter', 'resolve'],
  },
  paying_cost_timing: {
    says: /respond .{0,30}(cost|sacrific)|sacrific\w* .{0,30}(cost|respond)|respond\w* .{0,30}(cost[oe]|sacrific)|as a cost|como cost[oe]/,
    rules: ['602.2*', '601.2h', '118.3', '117.3c'],
  },
  timing_permission: {
    says: /sorcery speed|instant speed|(any|main) phase|velocidad de (conjuro|instantaneo)|fase principal|\bflash\b|destello/,
    rules: ['117.1*', '307.1', '601.3'],
    glossary: ['flash', 'active player'],
  },
  turn_structure: {
    says: /upkeep|end step|cleanup|draw step|untap step|mantenimiento|paso final|end of turn|final del turno|fase de/,
    rules: ['500.2', '503.1', '513.1', '513.2', '514.1', '514.2', '514.3'],
  },
  extra_turn: { says: /extra turn|turnos? extra|turno adicional|skip .{0,15}turn|saltar .{0,15}turno/, rules: ['500.7', '500.8', '500.11'] },
  // ── Spells and abilities ──
  countering: {
    says: /\bcounter(s|ed|ing|spell)?\b|contrarrest|contra ?hechizo|can'?t be countered/,
    rules: ['608.2b', '608.2n', '101.2'],
    glossary: ['counter'],
  },
  targeting: {
    says: /target|objetivo|hace blanco|elige|eleg/,
    rules: ['115.1*', '608.2b', '601.2c', '115.10a'],
    glossary: ['target'],
  },
  triggers: {
    says: /trigger|\bwhen(ever)?\b|dispar|\betb\b|enters|cuando entra|entra al campo|\bentra\b|se activa sol/,
    rules: ['603.2', '603.2c', '603.3', '603.3b', '603.4', '603.6a', '603.10', '603.10a'],
    glossary: ['triggered ability'],
  },
  dies: {
    says: /\bdies?\b|\bdied\b|\bmuere\b|\bmuera|\bmurio|cementerio|graveyard/,
    rules: ['700.4', '603.6c', '603.10a', '704.3'],
    glossary: ['dies'],
  },
  activated: {
    says: /activat|\bactiva(r|n|do)?\b|summoning sick|mareo|mareada|invocacion/,
    rules: ['602.1', '602.2*', '602.5a', '302.6'],
    glossary: ['activated ability'],
  },
  cant_beats_can: { says: /\bcan'?t\b|cannot|no puede/, rules: ['101.2', '101.3'] },
  copying: {
    says: /\bcop(y|ies|ied)\b|\bcopia/,
    rules: ['707.2', '707.10', '707.10c', '107.3i', '707.9'],
    glossary: ['copy'],
  },
  cast_or_put: { says: /\bcast(ing)?\b .{0,40}(copy|put)|no (fue|es) lanzad|sin lanzar|was(n'?t| not) cast|put .{0,20}onto the battlefield|poner .{0,20}en (el )?(campo|mesa)/, rules: ['601.2', '110.4', '707.10'], glossary: ['cast'] },
  cascade: { says: /cascade|cascada/, rules: ['202.3', '118.9c'], glossary: ['cascade'], cards: /cascade/ },
  storm: kw(/\bstorm\b|tormenta/, 'storm'),
  flashback: { says: /flashback|retrospectiva|from (her|his|their|the) graveyard|desde (el|su) cementerio/, rules: ['118.9d', '601.2f'], glossary: ['flashback'], cards: /flashback/ },
  // ── Objects and zones ──
  tokens: { says: /token|\bfichas?\b/, rules: ['111.2', '111.7', '111.8', '614.16'], glossary: ['token'] },
  control: {
    says: /\bcontrol|\bowner|\bowns?\b|\bdueno|\bdueña|\brob(o|a|ar|aron)\b|steal|stole/,
    rules: ['110.2*', '108.3', '108.4', '800.4a', '800.4c'],
    glossary: ['control, controller', 'owner'],
  },
  exile: { says: /exil/, rules: ['406.1', '406.2', '400.7', '610.3'], glossary: ['exile'] },
  new_object: { says: /blink|flicker|parpade|comes? back|regres|new object|return\w* to the battlefield/, rules: ['400.7', '603.6c', '110.5b'] },
  counters: { says: /[+-]1\/[+-]1|\bcounters\b|contador/, rules: ['122.1', '122.1a', '122.2', '122.3', '122.6', '613.4c'], glossary: ['counter'] },
  phasing: kw(/phas(e|es|ed|ing) (out|in)|phasing|desvanec|desfas/, 'phasing'),
  face_down: { says: /face[- ]down|morph|manifest|boca abajo|metamorfosis/, rules: ['708.2', '708.4', '202.3a'], glossary: ['face down', 'morph'] },
  double_faced: { says: /double[- ]faced|transform|back face|doble cara|transform|reverso/, rules: ['712.8*', '202.3b'], glossary: ['transform'] },
  // ── Continuous effects and replacement ──
  layers: {
    says: /\blayers?\b|\bcapas?\b|timestamp|lose\w* all abilities|pierd\w* .{0,20}habilidades|base power|fuerza base|-\d+\/-\d+|menos (uno|dos|tres|cuatro|cinco|seis|siete|ocho)/,
    rules: ['613.1*', '613.4*', '613.7', '613.8', '704.5f'],
  },
  replacement: {
    says: /instead|\ben vez\b|en lugar|reempla|replacement|doubl|doble|duplic/,
    rules: ['614.1a', '614.5', '614.6', '616.1', '614.15'],
    glossary: ['replacement effect'],
  },
  prevention: { says: /prevent|preven/, rules: ['615.1', '615.6', '615.12'], glossary: ['prevention effect'] },
  state_based: {
    says: /state[- ]based|0 life|zero life|toughness|resistencia|0 de vida|cero de vida|lethal|letal|legend rule|regla de (la )?leyenda|legendari/,
    rules: ['704.3', '704.5a', '704.5f', '704.5g', '704.5h', '704.5j', '704.4'],
  },
  // ── Combat ──
  combat: {
    says: /\battack|\bblock|\batac|\bbloque|combat/,
    rules: ['508.1a', '508.1c', '509.1a', '509.1b', '509.1h', '510.1b', '510.1c', '506.4'],
  },
  goad: kw(/\bgoad|acosar|aguijon|provoc/, 'goad'),
  trample: { says: /trampl|arroll/, rules: [], glossary: ['trample'] },
  deathtouch: { says: /deathtouch|toque mortal/, rules: ['704.5h', '510.1c'], glossary: ['deathtouch'] },
  first_strike: { says: /(first|double) strike|dana primero|danar primero|(primer|doble) golpe|dobla dano/, rules: ['510.4'], glossary: ['first strike', 'double strike'] },
  lifelink: { says: /lifelink|vinculo vital/, rules: ['120.3f'], glossary: ['lifelink'] },
  evasion: kw(/\bflying|\bmenace|\bvuela|volar|amenaza|\breach\b|alcance/, 'flying', 'menace', 'reach'),
  // ── Protection ──
  protection: { says: /protection|proteccion/, rules: ['702.16a', '702.16b', '702.16c', '702.16d', '702.16e', '702.16f', '115.10a', '608.2b'], glossary: ['protection'] },
  hexproof: { says: /hexproof|antimalefic|shroud|velo\b/, rules: ['608.2b', '115.10a'], glossary: ['hexproof', 'shroud'] },
  ward: { says: /\bward\b|salvaguarda|\bguarda\b/, rules: ['118.12a', '603.2'], glossary: ['ward'] },
  indestructible: { says: /indestruct/, rules: ['704.5f', '704.5g', '704.5h'], glossary: ['indestructible', 'destroy'] },
  destroy_sacrifice: { says: /destr[ouy]|\bsacrific/, rules: ['115.10a'], glossary: ['destroy', 'sacrifice'] },
  regenerate: kw(/regenera/, 'regenerate'),
  // ── The game itself ──
  win_lose: { says: /los(e|es|t) the game|win(s)? the game|pierde (el juego|la partida)|gana (el juego|la partida)|empate|\bdraw(n)? game/, rules: ['104.2*', '104.3*', '104.4a', '101.2'] },
  player_left: { says: /left the game|concede|scoop|se (rinde|rindio|sale|salio)|abandona|eliminad/, rules: ['104.3a', '800.4a', '800.4c', '800.4d', '800.4e'] },
  draw_library: { says: /empty library|draw\w* .{0,20}(card|empty)|biblioteca vacia|rob\w* .{0,15}cartas?|sin cartas/, rules: ['121.2', '121.3', '104.3c', '704.5b'] },
  monarch: { says: /monarch|monarca/, rules: ['726.1', '726.2', '726.3', '726.4'], glossary: ['monarch'] },
  initiative: { says: /initiative|iniciativa/, rules: ['727.1', '727.2', '727.3'], glossary: ['initiative'] },
  land_play: { says: /land (drop|per turn)|play\w* .{0,15}lands?|bajar .{0,15}tierra|tierras? por turno|jugar .{0,15}tierra/, rules: ['305.1', '305.2*', '116.2a', '505.6b'] },
  planeswalker: { says: /planeswalker|loyalty|lealtad/, rules: ['306.5*', '306.7', '606.3', '120.3c'], glossary: ['planeswalker'] },
  auras_equipment: { says: /\baura|equip|encant\w* a|enchanted|attach|anexa/, rules: ['303.4*', '301.5*', '704.5m', '704.5n'] },
} satisfies Record<string, Concept>;

export type ConceptId = keyof typeof CONCEPTS;
export const CONCEPT_IDS = Object.keys(CONCEPTS) as ConceptId[];
export const isConcept = (v: unknown): v is ConceptId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(CONCEPTS, v);

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'").toLowerCase();

/** The ideas a debate touches, in the order above (costs first). */
export function conceptsIn(text: string): ConceptId[] {
  const t = plain(text);
  return CONCEPT_IDS.filter((id) => CONCEPTS[id].says.test(t));
}
