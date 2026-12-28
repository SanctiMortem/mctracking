/**
 * Our own `@expo/vector-icons` is the two families the app uses (components/ui/iconFamilies.ts), not all 15. Packages keep theirs.
 * `next`: how Metro finds everything else.
 */
const path = require('path');

const icons = path.join(__dirname, 'components', 'ui', 'iconFamilies.ts');
module.exports = (next) => (context, name, platform) => {
  if (name === '@expo/vector-icons' && !/(^|[/\\])node_modules[/\\]/.test(path.relative(__dirname, context.originModulePath))) return { type: 'sourceFile', filePath: icons };
  return (next ?? context.resolveRequest)(context, name, platform);
};
