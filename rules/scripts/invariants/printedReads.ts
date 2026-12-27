/**
 * Where the engine reads the PRINTED card: `npx tsx rules/scripts/invariants/printedReads.ts`.
 *
 * What an object is on the battlefield or the stack comes from the readers that know its layers, its copy, its face
 * and its half (docs/ENGINE_AUDIT.md: what kept going wrong was one place that still read the printed card). This
 * lists every place that doesn't: with the types of the TypeScript checker, not by the names of variables.
 *
 *   def         a card definition or a rules record looked up with a card's own `.defId` (not what it copies)
 *   field       a printed value read off a card definition or one of its faces (name, type line, cost, colours …)
 *   front       the first face of a rules record or a card definition taken outright (`faces[0]`)
 *   abilities   in rules/engine and rules/stack: a card's rules record looked up (`behaviourOf(…)`), or the abilities of one
 *               face read off a record (`.faces[…].abilities`), which know nothing of what was given or lost: a permanent's
 *               abilities come from `abilitiesNow` or `recordNow` (rules/engine/abilitiesNow.ts), its statics from
 *               `liveStatics`, a spell's from `spellAbilities`
 *   owner       a card's owner (108.3), where its controller ("you", 109.5) may be meant
 *
 * Every one of them stands in printedReads.allow.json with the reason why the printed card is right there; the guard is
 * __tests__/unit/rules/printedReads.test.ts. An entry is a file, the function around the read and the expression, so
 * moving lines changes nothing; the same expression twice in one function is one entry with a count. A reason that starts
 * with "OPEN" is a read known to be wrong (or only a rough judgement) and still to be repaired, not a proof.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';

export type ReadKind = 'def' | 'field' | 'front' | 'owner' | 'abilities';
export interface PrintedRead { file: string; line: number; fn: string; kind: ReadKind; expr: string }
/** One allowed read: `n` times this expression in this function (1 when absent), and why the printed card is right. */
export interface Allowed { fn: string; kind: ReadKind; expr: string; n?: number; why: string }
export type AllowFile = Record<string, Allowed[]>;

const ROOT = path.resolve(__dirname, '../../..');
export const ALLOW_PATH = path.join(__dirname, 'printedReads.allow.json');
export const FOLDERS = ['rules/engine', 'rules/stack', 'rules/state', 'rules/sba', 'rules/ai', 'game'];

/** Where the abilities of permanents and spells are read, but for the readers themselves and what makes or describes records. */
const ABILITY_FOLDERS = /^rules\/(engine|stack)\/(?!(abilitiesNow|catalog|halves|tokens|unknown|scenarios|sandbox)\.ts$)/;

const FIELDS = new Set(['typeLine', 'manaCost', 'manaValue', 'colors', 'power', 'toughness', 'loyalty', 'oracleText', 'name', 'faces']);

function sources(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name) ? [`${dir}/${e.name}`] : []));
}

/** The name of the function (or constant) a node is in, outermost first: "resolve.moveCards". */
function around(node: ts.Node): string {
  const names: string[] = [];
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isClassDeclaration(n)) && n.name) names.unshift(n.name.getText());
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer) || ts.isSourceFile(n.parent.parent.parent))) names.unshift(n.name.text);
  }
  return names.join('.') || '(file)';
}

const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim();

export function printedReads(folders: string[] = FOLDERS): PrintedRead[] {
  const files = folders.flatMap(sources);
  const program = ts.createProgram(files.map((f) => path.join(ROOT, f)), {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, strict: true, noEmit: true,
    skipLibCheck: true, resolveJsonModule: false, types: [], lib: ['lib.es2023.d.ts'], baseUrl: ROOT, paths: { '@/*': ['./*'] },
  });
  const checker = program.getTypeChecker();
  /** The interface a property was declared in, through Pick, unions and optional chains. */
  const homes = (name: ts.Node): Set<string> => {
    const out = new Set<string>();
    const add = (s: ts.Symbol | undefined) => { for (const d of s?.declarations ?? []) if (ts.isInterfaceDeclaration(d.parent)) out.add(d.parent.name.text); };
    add(checker.getSymbolAtLocation(name));
    return out;
  };
  const isDefOrRecord = (n: ts.Expression): boolean => {
    const t = checker.getNonNullableType(checker.getTypeAtLocation(n));
    return (t.isUnion() ? t.types : [t]).some((x) => ['CardDef', 'CardBehaviour'].includes(x.symbol?.name ?? ''));
  };
  /** A call of a function that answers with a card's record, whatever the variable is called. */
  const asksRecord = (n: ts.CallExpression): boolean => n.arguments.length === 1 && /^BehaviourOf$/.test(checker.getTypeAtLocation(n.expression).aliasSymbol?.name ?? '') || /(^|\.)(behaviourOf|bOf)$/.test(n.expression.getText());
  const asksNow = (n: ts.CallExpression): boolean => /(^|\.)(recordNow|withAllGranted|withGrantedAbilities|withGrantedKeywords)$/.test(n.expression.getText());
  /** Reads a card's own `.defId`, with no `copyOf` beside it and not only as the word a key is made of. */
  const ownDefId = (key: ts.Node): boolean => {
    let own = false, copy = false;
    const walk = (n: ts.Node): void => {
      if (ts.isPropertyAccessExpression(n)) { if (n.name.text === 'defId') own = true; if (n.name.text === 'copyOf') copy = true; }
      ts.forEachChild(n, walk);
    };
    walk(key);
    return own && !copy;
  };
  const out: PrintedRead[] = [];
  for (const file of files) {
    const sf = program.getSourceFile(path.join(ROOT, file))!;
    const hit = (node: ts.Node, kind: ReadKind) => out.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, fn: around(node), kind, expr: squeeze(node.getText()) });
    const visit = (n: ts.Node): void => {
      if (ABILITY_FOLDERS.test(file)) {
        if (ts.isCallExpression(n) && asksRecord(n)) hit(n, 'abilities');
        else if (ts.isPropertyAccessExpression(n) && n.name.text === 'abilities' && ts.isElementAccessExpression(n.expression) && ts.isPropertyAccessExpression(n.expression.expression) && n.expression.expression.name.text === 'faces') {
          // (Read straight off a lookup: one read, not two. Off `recordNow` or `withAllGranted` it is what the object has now.)
          let from: ts.Node = n.expression.expression.expression;
          while (ts.isParenthesizedExpression(from) || ts.isNonNullExpression(from)) from = from.expression;
          if (!ts.isCallExpression(from) || !asksNow(from)) { if (!ts.isCallExpression(from) || !asksRecord(from)) hit(n, 'abilities'); }
        }
      }
      if (ts.isElementAccessExpression(n)) {
        if (ownDefId(n.argumentExpression) && isDefOrRecord(n)) hit(n, 'def');
        else if (ts.isNumericLiteral(n.argumentExpression) && n.argumentExpression.text === '0' && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'faces' && [...homes(n.expression.name)].some((h) => h === 'CardDef' || h === 'CardBehaviour')) hit(n, 'front');
      } else if (ts.isCallExpression(n) && n.arguments.length >= 1 && ownDefId(n.arguments[0]) && isDefOrRecord(n)) hit(n, 'def');
      // The printed mana value has one reader (rules/engine/halves.ts); asking it is a read like any other.
      if (ts.isCallExpression(n) && n.expression.getText() === 'defManaValue') hit(n, 'field');
      if (ts.isPropertyAccessExpression(n)) {
        const h = FIELDS.has(n.name.text) || n.name.text === 'owner' ? homes(n.name) : null;
        const write = ts.isBinaryExpression(n.parent) && n.parent.left === n && n.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
        if (h && !write) {
          if (n.name.text === 'owner') { if (h.has('CardInstance')) hit(n, 'owner'); }
          // (`faces[0]` is already a "front".)
          else if ((h.has('CardDef') || h.has('CardFace')) && !(ts.isElementAccessExpression(n.parent) && ts.isNumericLiteral(n.parent.argumentExpression) && n.parent.argumentExpression.text === '0')) hit(n, 'field');
        }
      } else if (ts.isBindingElement(n) && ts.isObjectBindingPattern(n.parent)) {
        const name = (n.propertyName ?? n.name).getText();
        if (FIELDS.has(name) || name === 'owner') {
          const p = checker.getTypeAtLocation(n.parent).getProperty(name);
          const h = new Set((p?.declarations ?? []).flatMap((d) => (ts.isInterfaceDeclaration(d.parent) ? [d.parent.name.text] : [])));
          if (name === 'owner' ? h.has('CardInstance') : h.has('CardDef') || h.has('CardFace')) hit(n, name === 'owner' ? 'owner' : 'field');
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

/** What the list and the code disagree on: reads nobody gave a reason for, and entries whose read is gone. */
export function printedDiff(reads: PrintedRead[], allow: AllowFile): { fresh: PrintedRead[]; stale: string[] } {
  const key = (file: string, x: { fn: string; kind: string; expr: string }) => [file, x.fn, x.kind, x.expr].join('\t');
  const left = new Map(Object.entries(allow).flatMap(([file, list]) => list.map((a) => [key(file, a), a.n ?? 1] as [string, number])));
  const fresh = reads.filter((r) => { const k = key(r.file, r), n = left.get(k) ?? 0; if (n > 0) left.set(k, n - 1); return n <= 0; });
  return { fresh, stale: [...left].filter(([, n]) => n > 0).map(([k, n]) => `${k.split('\t').join('  ')}${n > 1 ? `  (${n} times)` : ''}`) };
}

if (require.main === module) {
  const t = Date.now();
  const r = printedReads();
  for (const x of r) console.log(`${x.file}:${x.line}\t${x.kind}\t${x.fn}\t${x.expr}`);
  console.error(r.length, Date.now() - t, 'ms');
}
