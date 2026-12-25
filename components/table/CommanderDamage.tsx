/**
 * Virtual table — commander damage (903.10a, 704.6c): what each player took from each enemy
 * commander, from the table's own counter (PlayerState.commanderDamage). Entered by hand with
 * steppers (engine on or off), dealt in combat by the rules engine; 21 from one commander and the
 * player loses (the event itself says so, so undo brings them back).
 */
import { Pressable, Text, View } from 'react-native';

import type { SeatId, TableEvent, TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { tableStyles } from './Sheet';
import { tw } from './words';

export interface EnemyCommander {
  /** `${ownerSeat}:${defId}` */
  key: string;
  name: string;
  owner: string;
}

/** The commanders of everyone but `seat` (each once, wherever the card is now). */
export function enemyCommanders(state: TableState, seat: SeatId): EnemyCommander[] {
  const seen = new Map<string, EnemyCommander>();
  for (const c of Object.values(state.cards)) {
    if (!c.commander || c.owner === seat) continue;
    const key = `${c.owner}:${c.defId}`;
    if (!seen.has(key)) seen.set(key, { key, name: state.defs[c.defId]?.name ?? tw('bar.commander'), owner: state.players[c.owner]?.name ?? '' });
  }
  // Damage from a commander whose card isn't at the table any more still counts.
  for (const key of Object.keys(state.players[seat]?.commanderDamage ?? {})) {
    if (seen.has(key)) continue;
    const owner = Number(key.slice(0, key.indexOf(':')));
    const defId = key.slice(key.indexOf(':') + 1);
    seen.set(key, { key, name: state.defs[defId]?.name ?? tw('bar.commander'), owner: state.players[owner]?.name ?? '' });
  }
  return [...seen.values()];
}

/** "⚔ 12 from Kaalia" for each commander that hurt `seat` (only those above 0), most first. */
export function commanderDamageLines(state: TableState, seat: SeatId): string[] {
  const taken = state.players[seat]?.commanderDamage ?? {};
  return Object.entries(taken)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key, n]) => `⚔ ${tw('opp.from', { n, name: state.defs[key.slice(key.indexOf(':') + 1)]?.name ?? tw('opp.aCommander') })}`);
}

/** ± steppers, one per enemy commander, for the commander damage `seat` took. */
export function CommanderDamageSteppers({ state, seat, dispatch, actor }: { state: TableState; seat: SeatId; dispatch: (e: TableEvent) => unknown; actor: SeatId }) {
  const styles = useThemedStyles(createStyles);
  const enemies = enemyCommanders(state, seat);
  if (!enemies.length) return <Text style={styles.empty}>{tw('opp.noEnemies')}</Text>;
  const taken = state.players[seat]?.commanderDamage ?? {};
  return (
    <View style={styles.list}>
      {enemies.map((c) => {
        const n = taken[c.key] ?? 0;
        const step = (delta: number) => dispatch({ type: 'commander_damage', seat: actor, to: seat, commander: c.key, delta });
        return (
          <View key={c.key} style={styles.row}>
            <View style={styles.who}>
              <Text style={styles.name} numberOfLines={1}>{c.name}</Text>
              {c.owner ? <Text style={styles.owner} numberOfLines={1}>{c.owner}</Text> : null}
            </View>
            <Pressable onPress={() => step(-1)} disabled={n <= 0} accessibilityRole="button" accessibilityLabel={tw('opp.minus', { name: c.name })} style={({ pressed }) => [styles.btn, pressed && styles.pressed, n <= 0 && styles.disabled]}>
              <Text style={styles.btnText}>−</Text>
            </Pressable>
            <Text style={[styles.value, n >= 21 && styles.lethal]} accessibilityLabel={tw('opp.took', { n, name: c.name })}>{n}</Text>
            <Pressable onPress={() => step(1)} accessibilityRole="button" accessibilityLabel={tw('opp.plus', { name: c.name })} style={({ pressed }) => [styles.btn, pressed && styles.pressed]}>
              <Text style={styles.btnText}>+</Text>
            </Pressable>
          </View>
        );
      })}
      <Text style={styles.hint}>{tw('opp.loses')}</Text>
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  list: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  who: { flex: 1, minWidth: 0 },
  name: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  owner: { fontFamily: T.font, color: T.muted, fontSize: 12 },
  btn: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  btnText: { fontFamily: T.fontTitle, color: T.text, fontSize: 22 },
  value: { fontFamily: T.fontNumber, color: T.text, fontSize: 22, minWidth: 34, textAlign: 'center' },
  lethal: { color: T.danger },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.35 },
  hint: { fontFamily: T.font, color: T.muted, fontSize: 12 },
  empty: { fontFamily: T.font, color: T.muted, fontSize: 13 },
}));
