/**
 * What `import … from '@expo/vector-icons'` means in the app (metro.config.js sends it here): the two families it draws
 * with. The package's own front door reads all 15 as the app opens, tables of glyphs included, and brings a font file for
 * each. A new family: add it here (iconFamilies.test.ts says so when it is missing).
 */
export { default as Feather } from '@expo/vector-icons/Feather';
export { default as Ionicons } from '@expo/vector-icons/Ionicons';
