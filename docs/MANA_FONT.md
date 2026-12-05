# Mana font (keyword, counter and mana symbols)

The virtual table draws keyword abilities, counters and mana pips with the **Mana** font by Andrew Gioia (https://github.com/andrewgioia/mana), version 1.18.0. It is the community-standard Magic symbol set.

- **Files:**
  - `assets/fonts/mana/mana.ttf`: the font, as published in the `mana-font` npm package.
  - `assets/fonts/mana/OFL.txt`: its licence.
- **Loading:** it is loaded as `"Mana"` in `app/_layout.tsx` (expo-font). The font is a bundled asset, so it ships with an OTA update.
- **Glyph map:** `components/table/manaGlyphs.ts` maps the font's CSS class names (`ms-ability-flying`, `ms-counter-plus`, `ms-w`, …) to their code points. It was generated from the package's `mana.css`; the CSS itself isn't committed.
- **Where it's used:** `components/table/cardIcons.ts` (keywords and counters) and `components/table/ManaPips.tsx` (the pay sheet and the floating pool).
- **Fallbacks:** a keyword or counter the set has no glyph for keeps the previous symbol or its first letters.

## Licences

- **The font** is under the SIL Open Font License 1.1. It may be bundled with the app; it may not be sold on its own, and the licence must ship with it (`OFL.txt`).
- **The CSS class names** come from the project's CSS, which is MIT licensed.
- **The symbol designs:** the project's README says "All mana, tap, and card type symbol images are copyright Wizards of the Coast". The glyphs are the project's own drawings of those symbols, used under Wizards' Fan Content Policy as fan projects commonly do.
- **Not used:** no Wizards or Arena artwork files. The package's other font (MPlantin, a commercial typeface) is not bundled either.
