const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The virtual table server (table-server/, Cloudflare) is not part of the app
// bundle; keep Metro from crawling it and its own node_modules.
const blockList = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(blockList) ? blockList : blockList ? [blockList] : []),
  /[/\\]table-server[/\\].*/,
];

config.resolver.resolveRequest = require('./metro.icons')(config.resolver.resolveRequest);

module.exports = config;
