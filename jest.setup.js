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
    return React.createElement(View, { testID: 'split-table' }, React.createElement(View, { testID: 'pane-theirs' }, theirs), React.createElement(View, { testID: 'pane-mine' }, mine, light), lane ? React.createElement(View, { testID: 'combat-lane-band' }, lane.node) : null,
      React.createElement(Handle, { locked, fixed, lock, share, onHold, onAuto }));
  },
}); });

// What the fingers read on the UI thread (components/table/fingerFlag.ts): a plain object.
jest.mock('@/components/table/fingerFlag', () => ({ useFingerFlag: (on) => require('react').useRef({ value: on }).current }));
// The table's foot is only animation (components/table/foot.tsx): many table tests stand in for reanimated themselves.
jest.mock('@/components/table/foot', () => ({
  Foot: require('react-native').View, LINE_MOVE_MS: 200,
  useLift: (height) => ({ value: height }), useFoot: (lift, from = 0) => ({ bottom: from + (lift ? lift.value : 0) }), useSlide: () => ({}),
}));
