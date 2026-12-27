/** The card being dragged now (DragLayer's provider sets it), or null. Its own context: only what reads it redraws as a drag starts or ends. */
import { createContext, useContext } from 'react';

export const DraggedCard = createContext<string | null>(null);
export const useDraggedCard = (): string | null => useContext(DraggedCard);
