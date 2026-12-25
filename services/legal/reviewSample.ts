/**
 * R-P4 fallback (PRIVACY_REQUIREMENTS §3.8, §7.1): store reviewers get no keys (Deepgram Terms
 * §1.3/§2.4 forbid sharing credentials). Instead the review account can open a sample AI recap,
 * so the AI recap screen can be reviewed without any key.
 *
 * Only Clerk user ids listed in the server env REVIEW_USER_IDS (comma-separated) get it; every
 * other account gets 404, and the app shows nothing. The sample is fixed text about made-up
 * players: no real person, no transcript, nothing from the database, no AI call.
 */
import type { NarrationRulesDebate } from '@/db/schema';
import type { Narration } from '@/services/narration';

export function reviewUserIds(env: string | undefined = process.env.REVIEW_USER_IDS): Set<string> {
  return new Set((env ?? '').split(',').map((s) => s.trim()).filter(Boolean));
}

export function isReviewAccount(userId: string | null | undefined, env?: string): boolean {
  return !!userId && reviewUserIds(env).has(userId);
}

type SampleText = { headline: string; paragraphs: string[]; moments: string[]; debate: NarrationRulesDebate };

const TEXT: Record<'en' | 'es', SampleText> = {
  en: {
    headline: 'Sample recap: Ana’s Slivers outlast the table',
    paragraphs: [
      'This is a sample of the AI recap the app writes after a recorded match. The players and the game are made up for App Review.',
      'Ana built a wide board of Slivers while Bo and Cy traded removal. On turn seven Bo’s Wrath of God cleared the table, but Ana rebuilt in two turns and swung for the win on turn ten.',
    ],
    moments: [
      'Turn 4: Cy’s Lightning Bolt takes Bo to 33.',
      'Turn 7: Bo casts Wrath of God; every creature is destroyed.',
      'Turn 10: Ana attacks with five Slivers for lethal.',
    ],
    debate: { question: 'Does Wrath of God destroy an indestructible creature?', outcome: 'No: indestructible creatures survive it. The table checked and played on.', ruling: { verdict: 'table_right', should: 'The indestructible creature stays on the battlefield.', explanation: 'Wrath of God destroys creatures, and a permanent with indestructible cannot be destroyed.', rules: ['702.12b'], cards: ['Wrath of God'], confidence: 0.98, edition: '2026-11-06' } },
  },
  es: {
    headline: 'Resumen de muestra: los Slivers de Ana aguantan a toda la mesa',
    paragraphs: [
      'Esta es una muestra del resumen con IA que la app escribe después de una partida grabada. Los jugadores y la partida son inventados para la revisión de la tienda.',
      'Ana armó una mesa ancha de Slivers mientras Bo y Cy se intercambiaban remoción. En el turno siete el Wrath of God de Bo limpió la mesa, pero Ana se rearmó en dos turnos y atacó para ganar en el turno diez.',
    ],
    moments: [
      'Turno 4: el Lightning Bolt de Cy deja a Bo en 33.',
      'Turno 7: Bo lanza Wrath of God; se destruyen todas las criaturas.',
      'Turno 10: Ana ataca con cinco Slivers, daño letal.',
    ],
    debate: { question: '¿Wrath of God destruye una criatura indestructible?', outcome: 'No: las criaturas indestructibles sobreviven. La mesa lo revisó y siguió jugando.', ruling: { verdict: 'table_right', should: 'La criatura indestructible se queda en el campo de batalla.', explanation: 'Wrath of God destruye criaturas, y un permanente con indestructible no puede ser destruido.', rules: ['702.12b'], cards: ['Wrath of God'], confidence: 0.98, edition: '2026-11-06' } },
  },
};

export function sampleNarration(lang: 'en' | 'es' = 'en'): Narration {
  const x = TEXT[lang];
  return {
    status: 'published',
    model: 'sample',
    headline: x.headline,
    narrative: x.paragraphs.join('\n\n'),
    key_moments: [...x.moments],
    rules_debates: [x.debate],
    speakers: [],
    created_at: '2026-12-01T20:00:00.000Z',
    annotations: [],
    paragraphs: x.paragraphs.map((text, i) => ({ id: `p${i}`, text })),
    moments: x.moments.map((text, i) => ({ id: `m${i}`, text })),
    debates: [{ id: 'd0', ...x.debate }],
    hidden_count: 0,
    my_flags: [],
    can_review: false,
    approvals: [],
    i_approved: false,
    publish_from: null,
    can_publish: false,
    roast: null,
  };
}
