// Jest global setup — provide required env vars so service modules load without crashing
process.env.DATABASE_URL = 'postgresql://test:test@localhost/test';
process.env.CLERK_SECRET_KEY = 'test_clerk_secret_key';
process.env.GOOGLE_CLIENT_ID = 'test_google_client_id';
process.env.GOOGLE_CLIENT_SECRET = 'test_google_client_secret';

// The table's two panes need the real gestures and animations, which the board's tests mock away: here they are
// plain views, both drawn. splitTable.test.tsx tests the real ones.
// (The handle is drawn only for what it is given, as the real one: a prop that changes for nothing shows in the counts.)
jest.mock('@/components/table/SplitPanes', () => { const Handle = require('react').memo(function Handle(p) { return require('react').createElement(require('react-native').View, { testID: 'line-padlock', ...p }); }); return ({
  SplitPanes: ({ theirs, mine, light, lane, locked, fixed, lock, share, onHold, onAuto }) => {
    const React = require('react');
    const { View } = require('react-native');
    return React.createElement(View, { testID: 'split-table' }, React.createElement(View, { testID: 'pane-theirs' }, theirs), React.createElement(View, { testID: 'pane-mine' }, mine, light), lane ? lane.node : null,
      React.createElement(Handle, { locked, fixed, lock, share, onHold, onAuto }));
  },
}); });

// The table's foot is only animation (components/table/foot.tsx): many table tests stand in for reanimated themselves.
jest.mock('@/components/table/foot', () => ({
  Foot: require('react-native').View, LINE_MOVE_MS: 200,
  useLift: (height) => ({ value: height }), useFoot: (lift, from = 0) => ({ bottom: from + (lift ? lift.value : 0) }), useSlide: () => ({}),
}));

// What the fingers read on the UI thread (components/table/fingerFlag.ts): a plain object.
jest.mock('@/components/table/fingerFlag', () => ({ useFingerFlag: (on) => require('react').useRef({ value: on }).current }));
// The combat stage's motion (components/table/stageMotion.tsx): what goes somewhere is simply there.
jest.mock('@/components/table/stageMotion', () => ({
  StageMotions: require('react').createContext({ ends: new Set(), still: false, now: { cards: 0, edge: 0, fade: 0 } }),
  Turn: ({ on, began, width, height, children }) => require('react').createElement(require('react-native').View, { testID: 'turn', began: began ?? on, style: { width, height, transform: [{ rotate: on ? '90deg' : '0deg' }] } }, children),
  // (Drawn again only when it says something else, as the real ones.)
  Place: require('react').memo(({ x, y, glides, way, style, of, ghost, ...rest }) => require('react').createElement(require('react-native').View, { ...rest, glides, style: [style, { left: x, top: y }, require('./components/table/laneHold').usePictureGone(of, ghost) && { opacity: 0 }] }), require('./components/table/samePlace').samePlace),
  PlaceStill: require('react').memo(({ x, y, glides, way, style, of, ghost, ...rest }) => require('react').createElement(require('react-native').View, { ...rest, style: [style, { left: x, top: y }, require('./components/table/laneHold').usePictureGone(of, ghost) && { opacity: 0 }] }), require('./components/table/samePlace').samePlace),
  Go: ({ to, from, edge, style, children, ...rest }) => require('react').createElement(require('react-native').View, { ...rest, at: to, style: [style, { left: to.x, top: to.y, opacity: to.opacity ?? 1 }] }, children),
}));
// What the lane answers under a finger (components/table/stageAims.tsx) lives on the UI thread: nothing to see in a test.
jest.mock('@/components/table/stageAims', () => ({ PartLight: () => null, AimEdge: () => null }));
// The arrows of the damage moment (components/table/stageBlow.tsx): one view per arrow, with where it goes; and the frames around the fights.
jest.mock('@/components/table/stageBlow', () => ({ usePlanOut: (out) => ({ planOut: out }), PlanView: require('react-native').View, PlanText: require('react-native').Text, BlowArrows: ({ arrows, run }) => require('react').createElement(require('react').Fragment, null, (run === null ? [] : arrows).map((p, i) => require('react').createElement(require('react-native').View, { key: i, testID: 'blow-line', accessibilityHint: run, arrow: p, style: { left: p.x, top: p.y, right: p.x + p.length * Math.cos(p.angle), bottom: p.y + p.length * Math.sin(p.angle) } }))) }));
// The bowed arrows of the show without the lane and of a spell's result (components/table/bowArrows.tsx): one view per arrow, and what waits for a landing.
jest.mock('@/components/table/bowArrows', () => ({ useBowClock: () => ({ t: { value: 0 }, out: { value: 1 }, leave: () => {} }), SpellArrows: ({ arrows, leaving }) => (leaving ? [] : arrows ?? []).map((a) => require('react').createElement(require('react-native').View, { key: a.key, testID: 'spell-arrow', arrow: a })), BowArrows: ({ arrows }) => arrows.map((a) => require('react').createElement(require('react-native').View, { key: a.key, testID: `bow-${a.key}`, arrow: a })), OnLanding: ({ at, to, children }) => require('react').createElement(require('react-native').View, { testID: 'on-landing', at, to }, children) }));
jest.mock('@/components/table/stageFrames', () => ({ StageFrames: ({ frames, on, final }) => require('react').createElement(require('react').Fragment, null, (on ? frames : []).map((f) => require('react').createElement(require('react-native').View, { key: f.key, testID: `fight-frame-${f.key}`, final, style: { left: f.x, top: f.y, width: f.width, height: f.height } }))) }));
