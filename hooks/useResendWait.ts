/** Seconds left before another code may be asked for. */
import { useCallback, useEffect, useState } from 'react';

export const RESEND_WAIT_S = 30;

export function useResendWait() {
  const [until, setUntil] = useState(0);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => {
      const next = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(next);
      if (next === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);

  const start = useCallback(() => {
    setUntil(Date.now() + RESEND_WAIT_S * 1000);
    setLeft(RESEND_WAIT_S);
  }, []);

  return { left, start };
}
