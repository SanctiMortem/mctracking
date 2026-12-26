/** Jest for `replay-library.ts scenes`: the unit project, with the engine's steps written down (tapSetup.ts). */
const unit = require('../../../jest.config.js').projects[0];
module.exports = { ...unit, displayName: 'scenes', rootDir: '../../..', setupFilesAfterEnv: ['<rootDir>/rules/scripts/replay/tapSetup.ts'] };
