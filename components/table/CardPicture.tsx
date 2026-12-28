/**
 * A card's picture, over whatever stands for the card while it isn't there. React Native draws nothing for a picture that
 * is on its way or didn't come, and never asks for it again (on Android a stalled one has no time limit either): the
 * counters of a permanent then lay over an empty table.
 *
 * One the phone has kept appears by itself: `words` show only once it has kept us waiting a moment, and the picture fades
 * in over them. One that failed, or of which nothing is heard, is asked for again (pictures.ts knows what came).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Image, StyleSheet, type ImageStyle, type StyleProp } from 'react-native';

import { imageSource } from '@/components/ui/imageSource';

import { came, hasCome, heard, largeOf, lastHeard, wanting } from './pictures';

/** A picture from the phone's own cache is there well before this. */
export const WORDS_AFTER_MS = 200;
export const FADE_MS = 160;
/** How long after a failure it is asked for again; the last one from then on. */
const AGAIN_MS = [1500, 5000, 15_000, 45_000, 120_000];
/** Nothing heard of any picture for this long: it is stuck, not waiting its turn. */
const SILENT_MS = 20_000;
/** …or nothing of this one, whatever the others do. */
const STUCK_MS = 90_000;

interface Props {
  small: string | null;
  normal: string | null;
  /** The normal size is needed (a card in the open hand, one read large, a board zoomed in). Once needed, it stays. */
  sharp?: boolean;
  /**
   * Read nearly full screen: the large size too, asked for now, over the one that is here. That one stays under it: the
   * system keeps the large one on the phone but, for its size, not ready in memory, so by itself it would come up blank.
   */
  full?: boolean;
  /** Its size, in a box that has one: it lies over the words. */
  style: StyleProp<ImageStyle>;
  /** What stands for the card. */
  words: () => ReactNode;
}

/** (Another card's picture starts from nothing.) */
export function CardPicture(props: Props) {
  return <Pictures key={`${props.small}|${props.normal}`} {...props} />;
}

function Pictures({ small, normal, sharp, full, style, words }: Props) {
  const wide = useRef(false);
  if (sharp || !small) wide.current = true;
  // One size is enough: the normal one when it is needed, unless only the small one is here to show meanwhile.
  const [first] = useState(() => (normal && (!small || (sharp && (hasCome(normal) || !hasCome(small)))) ? normal : small));
  if (!first) return words();
  const large = full ? largeOf(normal) : null;
  return (
    <>
      <Picture uri={first} other={first === normal ? small : normal} style={style} words={words} />
      {large ? <Picture uri={large} other={first === normal ? null : normal} style={style} />
        : wide.current && normal && first !== normal ? <Picture uri={normal} other={null} style={style} /> : null}
    </>
  );
}

/**
 * What a try asks for. The first: the picture. After a failure: the same one past what was kept of it, and the other
 * size every second time, or at once when that one is here. One that came before is still kept: asked for as ever.
 */
function ask(uri: string, other: string | null, tries: number) {
  const from = tries && other && !hasCome(uri) && (hasCome(other) || tries % 2 === 0) ? other : uri;
  return { from, source: tries && !hasCome(from) ? { ...imageSource(from), cache: 'reload' as const } : imageSource(from) };
}

function Picture({ uri, other, style, words }: { uri: string; other: string | null; style: StyleProp<ImageStyle>; words?: () => ReactNode }) {
  const [tries, setTries] = useState(0);
  const [now, setNow] = useState<'coming' | 'there' | 'failed'>('coming');
  /** The words are up (until the picture has faded in over them). */
  const [said, setSaid] = useState(false);
  const shown = useRef(new Animated.Value(1)).current;
  /** When something of this one last came. */
  const mine = useRef(0);
  // Decided once a try: a picture that comes meanwhile must not change what this one is asking for.
  const { from, source } = useMemo(() => ask(uri, other, tries), [uri, other, tries]);

  useEffect(() => {
    if (now !== 'coming') return;
    return wanting();
  }, [now, tries]);
  useEffect(() => {
    if (now === 'there' || said || !words) return;
    const say = () => { shown.setValue(0); setSaid(true); };
    if (now === 'failed') { say(); return; }
    const t = setTimeout(say, WORDS_AFTER_MS);
    return () => clearTimeout(t);
  }, [now, said, shown, !words]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (now !== 'there' || !said) return;
    Animated.timing(shown, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();
    const t = setTimeout(() => setSaid(false), FADE_MS + 40);
    return () => clearTimeout(t);
  }, [now, said, shown]);
  useEffect(() => {
    if (now === 'there') return;
    let t: ReturnType<typeof setTimeout>;
    const again = () => { setTries((n) => n + 1); setNow('coming'); };
    if (now === 'failed') { t = setTimeout(again, AGAIN_MS[Math.min(tries, AGAIN_MS.length - 1)]); return () => clearTimeout(t); }
    let start = Date.now();
    const wait = (ms: number) => {
      const due = Date.now() + ms;
      t = setTimeout(() => {
        const at = Date.now();
        // (The app slept: the wait counts from now.)
        if (at - due > 5000) { start = at; wait(SILENT_MS); return; }
        const own = at - Math.max(start, mine.current), any = at - Math.max(start, lastHeard());
        if (any >= SILENT_MS || own >= STUCK_MS) again();
        else wait(Math.min(SILENT_MS - any, STUCK_MS - own));
      }, ms);
    };
    wait(SILENT_MS);
    return () => clearTimeout(t);
  }, [now, tries]);

  return (
    <>
      {said && words ? words() : null}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: shown }]} pointerEvents="none">
        <Image
          key={tries}
          source={source}
          style={style}
          resizeMode="cover"
          fadeDuration={0}
          onProgress={() => { mine.current = Date.now(); heard(); }}
          onLoad={() => { came(from); setNow('there'); }}
          onError={() => setNow('failed')}
        />
      </Animated.View>
    </>
  );
}
