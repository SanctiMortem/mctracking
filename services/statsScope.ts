/**
 * Which matches count towards statistics: completed ones, except virtual
 * table games. Table games are still a Labs test, so they never touch
 * win rates, rankings or deck stats. Drop the `mode` check to count them.
 */
import { and, eq, ne } from 'drizzle-orm';

import { matches } from '@/db/schema';

export const countedMatch = and(eq(matches.status, 'completed'), ne(matches.mode, 'table'))!;
