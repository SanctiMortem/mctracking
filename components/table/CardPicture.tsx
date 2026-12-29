/**
 * A card's picture, over whatever stands for the card while it isn't there. React Native draws nothing for a picture that
 * is on its way or didn't come, and never asks for it again (on Android a stalled one has no time limit either): the
 * counters of a permanent then lay over an empty table.
 *
 * One the phone has kept appears by itself: `words` show only once it has kept us waiting a moment, and the picture fades
 * in over them. One that failed, or of which nothing is heard, is asked for again (pictures.ts knows what came,
 * pictureRoads.ts when and by which way).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Image, StyleSheet, type ImageStyle, type StyleProp } from 'react-native';

import { imageSource } from '@/components/ui/imageSource';

import { askAgain, forgetFile, hasFile, theOtherWay, wayOf, type Tile, type Way } from './pictureRoads';
import { came, hasCome, heard, largeOf, lastHeard, wanting } from './pictures';

/** A picture from the phone's own cache is there well before this. */
export const WORDS_AFTER_MS = 200;
export const FADE_MS = 160;
/** Nothing heard of any picture for this long: it is stuck, not waiting its turn. */
export const SILENT_MS = 12_000;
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
  const [first] = useState(() => (normal && (!small || (sharp && (isHere(normal) || !isHere(small)))) ? normal : small));
  /** The normal one didn't come and the small one did: it is shown, and the normal one asked for over it. */
  const [fell, setFell] = useState(false);
  if (!first) return words();
  const large = full ? largeOf(normal) : null;
  return (
    <>
      <Picture uri={first} other={first === normal ? small : normal} style={style} words={words} onOther={first === normal ? () => setFell(true) : undefined} />
      {large ? <Picture uri={large} other={first === normal ? null : normal} style={style} />
        : wide.current && normal && (fell || first !== normal) ? <Picture uri={normal} other={null} style={style} /> : null}
    </>
  );
}

/** Here already, by either way. */
const isHere = (uri: string | null | undefined) => hasCome(uri) || (!!uri && hasFile(uri));

/**
 * What a try asks for. The first: the picture. After a failure: the small size, a fifth of the normal one, for as long
 * as it is the network that fails (the normal one every fourth time, should the small one be spoilt); where the host lacks
 * one, the two in turns; at once the one that is here. Past what was
 * kept of it, unless it came before.
 */
function ask(uri: string, other: string | null, tries: number, lostOn: Way | undefined, lacks: boolean) {
  const light = other?.includes('/small/') ? other : uri;
  const from = !tries || !other || isHere(uri) ? uri : isHere(other) ? other : lacks ? (tries % 2 ? uri : other) : tries % 4 ? light : light === uri ? other : uri;
  return { from, way: hasFile(from) ? 'other' as const : tries || !hasCome(from) ? wayOf(lostOn) : 'system' as const, source: tries && !hasCome(from) ? { ...imageSource(from), cache: 'reload' as const } : imageSource(from) };
}

function Picture({ uri, other, style, words, onOther }: { uri: string; other: string | null; style: StyleProp<ImageStyle>; words?: () => ReactNode; onOther?: () => void }) {
  const [tries, setTries] = useState(0);
  const [now, setNow] = useState<'coming' | 'there' | 'failed'>('coming');
  /** The words are up (until the picture has faded in over them). */
  const [said, setSaid] = useState(false);
  const shown = useRef(new Animated.Value(1)).current;
  /** When something of this one last came. */
  const mine = useRef(0);
  const tile = useRef<Tile>({ bad: 0, woken: 0 }).current;
  /** Why it is lost, for the queue. */
  const lost = useRef<{ why: 'failed' | 'silent'; code?: number }>({ why: 'failed' });
  /** Fetched the other way: where it lies. */
  const [file, setFile] = useState<{ uri: string } | null>(null);
  // Decided once a try: a picture that comes meanwhile must not change what this one is asking for.
  const { from, way, source } = useMemo(() => ask(uri, other, tries, tile.lostOn, tile.lacks ?? false), [uri, other, tries, tile]);
  const lose = (why: 'failed' | 'silent', code?: number) => { lost.current = { why, code }; tile.lostOn = way; tile.lacks ||= code === 404 || code === 403 || code === 410; setFile(null); setNow('failed'); };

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
    if (now === 'failed') return askAgain(tile, lost.current.why, lost.current.code, () => { setTries((n) => n + 1); setNow('coming'); });
  }, [now, tile]);
  useEffect(() => {
    if (now !== 'coming' || way !== 'other') return;
    let gone = false;
    theOtherWay(from).then((uri) => { if (!gone) setFile({ uri }); }, (e: Error) => {
      if (!gone) lose(e.message === 'silent' ? 'silent' : 'failed', Number(/status:? (\d{3})/.exec(e.message)?.[1]) || undefined);
    });
    return () => { gone = true; };
  }, [now, way, from]);
  useEffect(() => {
    if (now !== 'coming' || way === 'other') return;
    let t: ReturnType<typeof setTimeout>;
    let start = Date.now();
    const wait = (ms: number) => {
      const due = Date.now() + ms;
      t = setTimeout(() => {
        const at = Date.now();
        // (The app slept: the wait counts from now.)
        if (at - due > 5000) { start = at; wait(SILENT_MS); return; }
        const own = at - Math.max(start, mine.current), any = at - Math.max(start, lastHeard());
        if (any >= SILENT_MS || own >= STUCK_MS) lose('silent');
        else wait(Math.min(SILENT_MS - any, STUCK_MS - own));
      }, ms);
    };
    wait(SILENT_MS);
    return () => clearTimeout(t);
  }, [now, tries, way]);

  return (
    <>
      {said && words ? words() : null}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: shown }]} pointerEvents="none">
        {/* (None while it is lost: a request that is stuck holds one of the system's four places.) */}
        {now === 'failed' || (way === 'other' && !file) ? null : <Image
          key={tries}
          source={way === 'other' ? file! : source}
          style={style}
          resizeMode="cover"
          fadeDuration={0}
          onProgress={() => { mine.current = Date.now(); heard(); }}
          onLoad={() => { tile.bad = tile.woken = 0; came(from, way); setNow('there'); if (from !== uri) onOther?.(); }}
          onError={(e) => { if (way === 'other') forgetFile(from); lose('failed', (e.nativeEvent as { responseCode?: number })?.responseCode); }}
        />}
      </Animated.View>
    </>
  );
}
