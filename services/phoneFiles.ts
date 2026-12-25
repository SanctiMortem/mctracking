/** Small JSON files kept on this phone, one folder per use. Null where there is no file system (web, tests). */
export interface PhoneFolder {
  read(key: string): Promise<string | null>;
  write(key: string, text: string): void;
  remove(key: string): void;
}

export function phoneFolder(name: string): PhoneFolder | null {
  try {
    // Loaded lazily: a build or a test without the module still works in memory.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const dir = new Directory(Paths.document, name);
    const file = (key: string) => new File(dir, `${key.replace(/[^a-zA-Z0-9-]/g, '')}.json`);
    return {
      async read(key) {
        const f = file(key);
        return f.exists ? f.text() : null;
      },
      write(key, text) {
        if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
        const f = file(key);
        if (!f.exists) f.create();
        f.write(text);
      },
      remove(key) {
        const f = file(key);
        if (f.exists) f.delete();
      },
    };
  } catch {
    return null;
  }
}
