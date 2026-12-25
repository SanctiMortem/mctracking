/** Lets an overlay inside a player's frame (poison, commander damage) close itself. */
import { createContext, useContext } from 'react';

const OverlayCloseContext = createContext<(() => void) | null>(null);

export const OverlayCloseProvider = OverlayCloseContext.Provider;

/** Closes the open overlay, or null outside one. */
export const useOverlayClose = () => useContext(OverlayCloseContext);
