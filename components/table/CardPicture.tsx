/**
 * A card's picture, over whatever stands for the card until it is there. React Native draws nothing for a picture that
 * is on its way or didn't come, and never asks for it again (on Android a stalled one has no time limit either): the
 * counters of a permanent then lay over an empty table. So `children` show until it has loaded, and one that failed or
 * is taking too long is asked for again, past anything kept from the failed try, in its other size every second time.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Image, StyleSheet, type ImageStyle, type StyleProp } from 'react-native';

import { imageSource } from '@/components/ui/imageSource';

/** How long after a failure it is asked for again; the last one from then on. */
const AGAIN_MS = [1500, 5000, 15_000, 45_000];
/** How long a picture may take before it counts as failed; longer each time, so a slow line gets there. */
const SLOW_MS = [20_000, 40_000, 90_000];
const at = (list: number[], k: number) => list[Math.min(k, list.length - 1)];

interface Props {
  uri: string;
  /** The same picture in another size. */
  other?: string | null;
  /** Its size, in a box that has one: it lies over `children`. */
  style: StyleProp<ImageStyle>;
  children: ReactNode;
}

/** (Another card's picture starts from nothing.) */
export function CardPicture(props: Props) {
  return <Picture key={props.uri} {...props} />;
}

function Picture({ uri, other, style, children }: Props) {
  const [tries, setTries] = useState(0);
  const [now, setNow] = useState<'coming' | 'there' | 'failed'>('coming');
  useEffect(() => {
    if (now === 'there') return;
    const timer = setTimeout(() => { setTries((n) => n + 1); setNow('coming'); }, now === 'failed' ? at(AGAIN_MS, tries) : at(SLOW_MS, tries));
    return () => clearTimeout(timer);
  }, [now, tries]);
  const from = imageSource(tries % 2 && other ? other : uri);
  return (
    <>
      {now === 'there' ? null : children}
      <Image
        key={tries}
        source={tries ? { ...from, cache: 'reload' } : from}
        style={[StyleSheet.absoluteFill, style]}
        resizeMode="cover"
        onLoad={() => setNow('there')}
        onError={() => setNow('failed')}
      />
    </>
  );
}
