/**
 * CardArtPicker — choose the printing a deck shows for one of its cards (the owner's pick of 2026-12-27: the gallery).
 *
 * Opened from the "Art" row of a card's detail on the deck screen, by the deck's owner. The printings are asked from
 * the server only when this opens (GET /api/decks/:id/card-art); touch one to light it and compare, one button uses it
 * (PUT), "Default art" goes back to the card's own picture. Two-faced cards are not offered (a picture per face).
 */
import { useEffect, useRef, useState } from 'react';
import { FlatList, Image, Modal, Pressable, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { imageSource } from '@/components/ui/imageSource';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import type { CardPrinting } from '@/services/scryfall';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

type Printings = { success: true; data: { printings: CardPrinting[]; in_use: string | null } };

export interface ChosenArt { scryfallId: string | null; imageUrl: string | null }

export function CardArtPicker({ deckId, rawName, name, visible, onClose, onChosen }: {
  deckId: string;
  /** The card's line in the list, and its name. */
  rawName: string;
  name: string;
  visible: boolean;
  onClose: () => void;
  /** Saved: the picture the deck shows now (imageUrl null: the card's own again, to be read from the server). */
  onChosen: (art: ChosenArt) => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const { getToken } = useAuth();
  // Clerk's getToken identity is unstable: held in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [prints, setPrints] = useState<CardPrinting[] | null>(null);
  const [inUse, setInUse] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const [everywhere, setEverywhere] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'saving' | 'failed'>('loading');

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setPrints(null); setLit(null); setEverywhere(false); setState('loading');
    (async () => {
      try {
        const token = await getTokenRef.current();
        const res = await apiFetch<Printings>(`/api/decks/${deckId}/card-art?name=${encodeURIComponent(name)}`, 'GET', undefined, token ?? undefined);
        if (cancelled) return;
        setPrints(res.data.printings); setInUse(res.data.in_use); setState('ready');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => { cancelled = true; };
  }, [visible, deckId, name]);

  const save = async (p: CardPrinting | null) => {
    setState('saving');
    try {
      const token = await getTokenRef.current();
      await apiFetch(`/api/decks/${deckId}/card-art`, 'PUT', { raw_name: rawName, scryfall_id: p?.scryfallId ?? null, image_url: p?.imageNormal ?? null, all_decks: everywhere }, token ?? undefined);
      onChosen({ scryfallId: p?.scryfallId ?? null, imageUrl: p?.imageNormal ?? null });
      onClose();
    } catch {
      setState('failed');
    }
  };

  const sheetWidth = Math.min(width, 560);
  const tile = Math.floor((sheetWidth - spacing[4] * 2 - 2 * 12 - 2) / 3);
  const chosen = prints?.find((p) => p.scryfallId === lit) ?? null;
  const busy = state === 'saving';
  const kind = (p: CardPrinting) => (p.kind ? t(`cardArt.kind.${p.kind}`) : '');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.wrap}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel={t('common.close')} />
        <View style={[styles.sheet, { width: sheetWidth }]}>
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>{name}</Text>
              <Text style={styles.sub}>
                {state === 'loading' ? t('cardArt.loading') : state === 'error' ? t('cardArt.error') : state === 'failed' ? t('cardArt.failed') : prints ? t('cardArt.count', { count: prints.length }) : ''}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          {prints && prints.length === 0 ? <Text style={styles.empty}>{t('cardArt.none')}</Text> : null}
          <FlatList
            data={prints ?? []}
            keyExtractor={(p) => p.scryfallId}
            numColumns={3}
            columnWrapperStyle={styles.row}
            contentContainerStyle={styles.grid}
            style={styles.list}
            renderItem={({ item: p }) => {
              const on = lit === p.scryfallId, current = inUse === p.scryfallId;
              return (
                <Pressable onPress={() => setLit(p.scryfallId)} style={{ width: tile, opacity: lit && !on ? 0.5 : 1 }} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${p.setName} ${p.year ?? ''} ${kind(p)}`} testID="art-tile">
                  <Image source={imageSource(p.imageNormal)} style={{ width: tile, height: tile * (680 / 488), borderRadius: tile * 0.05 }} resizeMode="cover" />
                  <View style={[styles.rule, current && styles.ruleOn]} />
                  <Text style={styles.set} numberOfLines={1}>{p.set}{p.year ? ` · ${p.year}` : ''}</Text>
                  {current ? <Text style={styles.inUse}>{t('cardArt.inUse')}</Text> : p.kind ? <Text style={styles.kind} numberOfLines={1}>{kind(p)}</Text> : null}
                </Pressable>
              );
            }}
          />

          {prints && prints.length ? (
            <>
              <Pressable onPress={() => setEverywhere((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: everywhere }} style={styles.everywhere} testID="art-everywhere">
                <View style={[styles.box, everywhere && styles.boxOn]}>{everywhere ? <Text style={styles.tick}>✓</Text> : null}</View>
                <Text style={styles.everywhereText}>{t('cardArt.allDecks')}</Text>
              </Pressable>
              <TouchableOpacity disabled={!chosen || busy} onPress={() => void save(chosen)} style={[styles.use, (!chosen || busy) && styles.useOff]} accessibilityRole="button" testID="art-use">
                <Text style={styles.useText}>{t('cardArt.use')}</Text>
                <Text style={styles.useHint} numberOfLines={1}>{chosen ? `${chosen.set}${chosen.year ? ` · ${chosen.year}` : ''}` : t('cardArt.useHint')}</Text>
              </TouchableOpacity>
              {inUse ? (
                <TouchableOpacity disabled={busy} onPress={() => void save(null)} style={styles.default} accessibilityRole="button" testID="art-default">
                  <Text style={styles.defaultText}>{t('cardArt.default')}</Text>
                </TouchableOpacity>
              ) : null}
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (t: AppTheme) => ({
  wrap: { flex: 1, justifyContent: 'flex-end' as const, alignItems: 'center' as const },
  scrim: { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.75)' },
  sheet: {
    maxHeight: '88%' as const,
    backgroundColor: t.colors.background.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    paddingBottom: spacing[4],
  },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingHorizontal: spacing[4], paddingTop: spacing[3], paddingBottom: spacing[2], borderBottomWidth: 1, borderBottomColor: t.colors.border.default },
  title: { color: t.colors.text.primary, fontFamily: t.typography.fontFamily.headline, fontSize: 18 },
  sub: { color: t.colors.text.muted, fontSize: 13, marginTop: 2 },
  close: { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const, marginRight: -8 },
  closeText: { color: t.colors.text.muted, fontSize: 18 },
  empty: { color: t.colors.text.muted, fontSize: 14, padding: spacing[4] },
  list: { flexGrow: 0 },
  grid: { paddingHorizontal: spacing[4], paddingTop: spacing[3], paddingBottom: spacing[2], rowGap: 14 },
  row: { columnGap: 12 },
  // (The one in use: a fine gold line under it, not a box.)
  rule: { height: 1, marginTop: 5, backgroundColor: 'transparent' },
  ruleOn: { backgroundColor: t.colors.accent.primary },
  set: { color: t.colors.text.primary, fontSize: 12, marginTop: 3 },
  kind: { color: t.colors.text.muted, fontSize: 11 },
  inUse: { color: t.colors.accent.primary, fontSize: 11 },
  everywhere: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, minHeight: 44, paddingHorizontal: spacing[4] },
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 1, borderColor: t.colors.text.muted, alignItems: 'center' as const, justifyContent: 'center' as const },
  boxOn: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  tick: { color: t.colors.accent.onPrimary, fontSize: 12, lineHeight: 14 },
  everywhereText: { color: t.colors.text.secondary, fontSize: 14 },
  use: { marginHorizontal: spacing[4], minHeight: 46, borderRadius: 8, paddingHorizontal: 14, backgroundColor: t.colors.accent.primary, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 12 },
  useOff: { opacity: 0.4 },
  useText: { color: t.colors.accent.onPrimary, fontSize: 15, fontWeight: t.typography.weight.semibold },
  useHint: { color: t.colors.accent.onPrimary, fontSize: 13, flexShrink: 1 },
  default: { minHeight: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  defaultText: { color: t.colors.text.muted, fontSize: 14 },
});
