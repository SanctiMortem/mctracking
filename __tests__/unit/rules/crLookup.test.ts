import { cr, crAvailable, crSearch, crSection, crWithSubrules } from '@/rules/cr/lookup';

// The rules text is downloaded, never committed: skip where it isn't there (CI).
const maybe = crAvailable() ? describe : describe.skip;

maybe('Comprehensive Rules lookup', () => {
  it('finds a rule by number, with or without the trailing dot', () => {
    expect(cr('702.8a')?.text).toMatch(/flash/i);
    expect(cr('117.3a.')?.id).toBe('117.3a');
    expect(cr('999.99z')).toBeNull();
  });
  it('lists sub-rules and sections', () => {
    expect(crWithSubrules('117.1').map((r) => r.id)).toEqual(expect.arrayContaining(['117.1', '117.1a']));
    expect(crSection('502').length).toBeGreaterThan(2);
  });
  it('searches by words', () => {
    expect(crSearch('untap step priority').map((r) => r.id)).toEqual(expect.arrayContaining(['502.4']));
  });
});
