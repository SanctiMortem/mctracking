/** The Labs switch "Claim your seat", followed live: Settings stays open underneath Labs. Null until read. */
import { useEffect, useState } from 'react';

import { isSeatClaimsEnabled, onSeatClaimsChange } from '@/services/labs/aiKeys';

export function useSeatClaims(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const read = () => void isSeatClaimsEnabled().then((value) => alive && setOn(value));
    read();
    const stop = onSeatClaimsChange(read);
    return () => { alive = false; stop(); };
  }, []);
  return on;
}
