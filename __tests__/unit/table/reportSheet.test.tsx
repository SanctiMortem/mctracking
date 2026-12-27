jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

/**
 * "This was wrong" at the table (components/table/ReportSheet.tsx): the newest line is ticked, or the one pressed; a reason
 * and a note are taken; saving keeps the report and touches nothing of the game; the list shares a report by hand.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';

import { listReports, setReportStore, type Moment, type ReportStore } from '@/components/table/faultReport';
import { ReportNote, ReportSheet } from '@/components/table/ReportSheet';
import type { TableState } from '@/game';
import { createTable } from '@/game';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

const files = new Map<string, string>();
const store: ReportStore = {
  list: () => [...files.keys()].filter((k) => k.startsWith('report-')), read: (id) => files.get(id) ?? null, write: (id, t) => { files.set(id, t); },
  remove: (id) => { files.delete(id); }, uri: (id) => `file:///${id}.txt`,
};
beforeEach(() => { files.clear(); setReportStore(store); jest.restoreAllMocks(); });
afterAll(() => setReportStore(undefined));

const view: TableState = createTable([{ name: 'Me', deck: { deckId: 'd', name: 'd', commanders: [], library: [] } }]);
const LOG = [1, 2, 3, 4, 5].map((n) => ({ seq: n, turn: 2, text: `line ${n}` }));
const frozen = JSON.stringify(view);
const moment: Moment = { view, log: LOG, table: { id: 'm-9', seat: 3 } };

it('ticks the newest line, takes a reason and a note, and keeps the report without touching the game', () => {
  const onSaved = jest.fn(), onClose = jest.fn();
  render(<ReportSheet visible moment={moment} onClose={onClose} onSaved={onSaved} />);
  const rows = screen.getAllByTestId('report-line');
  expect(rows).toHaveLength(3);
  expect(rows[0]).toHaveProp('accessibilityState', { checked: true });
  expect(screen.getByText('line 5')).toBeTruthy();
  expect(screen.queryByText('line 2')).toBeNull();
  fireEvent.press(screen.getByTestId('report-earlier'));
  expect(screen.getByText('line 1')).toBeTruthy();
  fireEvent.press(screen.getAllByTestId('report-line')[3]);
  fireEvent.press(screen.getByTestId('report-reason-wrongPlayer'));
  fireEvent.changeText(screen.getByTestId('report-note'), 'I should choose');
  fireEvent.press(screen.getByText(en.table.report.save));
  expect(onSaved).toHaveBeenCalledWith(true);
  expect(onClose).toHaveBeenCalled();
  const [r] = listReports();
  expect(r.about).toMatchObject({ kind: 'line', text: 'line 2', seq: 2 });
  expect(r.reason).toBe('wrongPlayer');
  expect(r.note).toBe('I should choose');
  expect(r.game).toEqual({ kind: 'table', tableId: 'm-9', seat: 3 });
  expect(JSON.stringify(view)).toBe(frozen);
});

it('a line pressed in the log is the one ticked, even far back', () => {
  render(<ReportSheet visible moment={moment} line={LOG[0]} onClose={() => {}} onSaved={() => {}} />);
  const rows = screen.getAllByTestId('report-line');
  expect(rows).toHaveLength(4);
  expect(rows[0]).toHaveProp('accessibilityState', { checked: true });
  fireEvent.press(screen.getByText(en.table.report.save));
  expect(listReports()[0].about.text).toBe('line 1');
});

it('says so when the phone cannot keep it', () => {
  setReportStore(null);
  const onSaved = jest.fn();
  render(<ReportSheet visible moment={moment} onClose={() => {}} onSaved={onSaved} />);
  fireEvent.press(screen.getByText(en.table.report.save));
  expect(onSaved).toHaveBeenCalledWith(false);
});

it('the list: what was flagged, on this phone until shared by hand', async () => {
  const first = render(<ReportSheet visible moment={moment} onClose={() => {}} onSaved={() => {}} />);
  fireEvent.press(screen.getByText(en.table.report.save));
  first.unmount();
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction } as never);
  render(<ReportSheet visible list moment={moment} onClose={() => {}} onSaved={() => {}} />);
  expect(screen.getByText(en.table.report.listTitle)).toBeTruthy();
  expect(screen.getByText('line 5')).toBeTruthy();
  expect(screen.getByText(new RegExp(en.table.report.onPhone))).toBeTruthy();
  await act(async () => { fireEvent.press(screen.getByTestId('report-share')); });
  expect(share).toHaveBeenCalledTimes(1);
  expect(screen.getByText(new RegExp(en.table.report.shared))).toBeTruthy();
  expect(screen.getByText(`${en.table.report.shareAgain} ›`)).toBeTruthy();
  expect(listReports()[0].shared).toBeTruthy();
});

it('a share sheet closed without sending leaves it "on this phone"', async () => {
  const first = render(<ReportSheet visible moment={moment} onClose={() => {}} onSaved={() => {}} />);
  fireEvent.press(screen.getByText(en.table.report.save));
  first.unmount();
  jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.dismissedAction } as never);
  render(<ReportSheet visible list moment={moment} onClose={() => {}} onSaved={() => {}} />);
  await act(async () => { fireEvent.press(screen.getByTestId('report-share')); });
  expect(listReports()[0].shared).toBeUndefined();
});

it('the sentence after saving leads to the list and goes by itself', () => {
  jest.useFakeTimers();
  const onList = jest.fn(), onDone = jest.fn();
  render(<ReportNote ok box={{ x: 0, y: 400, width: 375 }} onList={onList} onDone={onDone} />);
  expect(screen.getByText(`✓ ${en.table.report.saved}`)).toBeTruthy();
  fireEvent.press(screen.getByTestId('report-note-list'));
  expect(onList).toHaveBeenCalled();
  act(() => { jest.advanceTimersByTime(6000); });
  expect(onDone).toHaveBeenCalled();
  jest.useRealTimers();
});

it('has the same words in both languages', () => {
  const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v as object, `${p}${k}.`) : [`${p}${k}`]));
  expect(keys(es.table.report).sort()).toEqual(keys(en.table.report).sort());
});
