/** An in-memory expo-file-system/legacy, enough for the recording store. */
export function makeFakeFs() {
  const files = new Map<string, string>();
  const dirs = new Set<string>();
  const norm = (p: string) => p.replace(/\/+$/, '');
  const fs = {
    cacheDirectory: 'file:///cache/',
    FileSystemUploadType: { BINARY_CONTENT: 0 },
    files,
    getInfoAsync: jest.fn(async (p: string) => {
      const k = norm(p);
      if (files.has(k)) return { exists: true, isDirectory: false, size: files.get(k)!.length };
      if (dirs.has(k) || [...files.keys()].some((f) => f.startsWith(`${k}/`))) return { exists: true, isDirectory: true };
      return { exists: false };
    }),
    makeDirectoryAsync: jest.fn(async (p: string) => {
      dirs.add(norm(p));
    }),
    readAsStringAsync: jest.fn(async (p: string) => {
      const v = files.get(norm(p));
      if (v === undefined) throw new Error('missing');
      return v;
    }),
    writeAsStringAsync: jest.fn(async (p: string, c: string) => {
      files.set(norm(p), c);
    }),
    deleteAsync: jest.fn(async (p: string) => {
      const k = norm(p);
      files.delete(k);
      for (const f of [...files.keys()]) if (f.startsWith(`${k}/`)) files.delete(f);
      for (const d of [...dirs]) if (d === k || d.startsWith(`${k}/`)) dirs.delete(d);
    }),
    moveAsync: jest.fn(async ({ from, to }: { from: string; to: string }) => {
      const v = files.get(norm(from));
      if (v === undefined) throw new Error('missing');
      files.delete(norm(from));
      files.set(norm(to), v);
    }),
    readDirectoryAsync: jest.fn(async (p: string) => {
      const k = `${norm(p)}/`;
      const names = new Set<string>();
      for (const f of files.keys()) if (f.startsWith(k)) names.add(f.slice(k.length).split('/')[0]);
      return [...names];
    }),
    uploadAsync: jest.fn(),
  };
  return fs;
}
