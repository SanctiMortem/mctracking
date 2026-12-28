/**
 * React Native's Modal as an iPhone treats it, for tests about sheets that follow one another. (jest's own Modal draws
 * whatever is `visible`, so it never shows this.) From RCTModalHostViewComponentView.mm and UIKit:
 *  - a screen presents one sheet at a time: one asked for while another is up, or still fading out, is dropped;
 *  - React Native counts the dropped one as presented and never asks again while it stays `visible`;
 *  - a Modal inside another Modal is presented by that one, not by the screen.
 */
import { createContext, type ReactNode, useContext, useLayoutEffect, useRef, useState } from 'react';

/** How long a sheet's fade-out takes. */
const FADE_MS = 350;
interface Presenter { up: object | null; leftAt: number }
const screenPresenter: Presenter = { up: null, leftAt: -Infinity };
const Presenting = createContext<Presenter>(screenPresenter);
/** Titles don't matter here: how many sheets were asked for and never came. */
export const dropped = { n: 0 };
export function freshScreen() { screenPresenter.up = null; screenPresenter.leftAt = -Infinity; dropped.n = 0; }

export default function Modal({ visible = true, children }: { visible?: boolean; children?: ReactNode }) {
  const by = useContext(Presenting);
  const me = useRef<Presenter>({ up: null, leftAt: -Infinity }).current;
  const [shown, setShown] = useState(false);
  useLayoutEffect(() => {
    if (!visible) return;
    if (by.up || Date.now() < by.leftAt + FADE_MS) { dropped.n++; return; }
    by.up = me;
    setShown(true);
    return () => { by.up = null; by.leftAt = Date.now(); setShown(false); };
  }, [visible, by, me]);
  return visible && shown ? <Presenting.Provider value={me}>{children}</Presenting.Provider> : null;
}
