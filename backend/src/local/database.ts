import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { deserialize, serialize } from 'node:v8';

const tables = [
  'Locations', 'Donations', 'DonationDrafts', 'DonationPhotos', 'DraftPhotos',
  'TrackingTokens', 'DonationSubmissions', 'CollectionBatches', 'Inventory',
  'NgoRequests', 'Deliveries', 'Notifications', 'AuditLogs', 'IdempotencyKeys',
  'StaffAccounts', 'StaffSessions', 'RegistrationRequests',
] as const;
type TableName = typeof tables[number];

/** One SQLite transaction per API operation, including all related records and audit entries. */
export class LocalDatabase {
  private readonly db: DatabaseSync;
  private readonly changes: (() => void)[] = [];
  private tail: Promise<unknown> = Promise.resolve();
  readonly pepper: Buffer;

  constructor(path: string) {
    const filename = path === ':memory:' ? path : resolve(path);
    if (filename !== ':memory:') {
      mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
      const pepperPath = filename + '.pepper';
      try {
        writeFileSync(pepperPath, randomBytes(32), { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
      this.pepper = readFileSync(pepperPath);
      if (this.pepper.length !== 32) throw new Error('Invalid local tracking secret.');
      chmodSync(pepperPath, 0o600);
    } else {
      this.pepper = randomBytes(32);
    }
    this.db = new DatabaseSync(filename);
    if (filename !== ':memory:') chmodSync(filename, 0o600);
    this.db.exec('PRAGMA busy_timeout = 10000; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
    for (const table of tables) {
      this.db.exec('CREATE TABLE IF NOT EXISTS ' + table + ' (id TEXT PRIMARY KEY, value BLOB NOT NULL)');
    }
  }

  table<V>(name: TableName, seeds: Iterable<[string, V]> = []): Map<string, V> {
    const rows = this.db.prepare('SELECT id, value FROM ' + name).all() as { id: string; value: Uint8Array }[];
    const original = new Map(rows.map(({ id, value }) => [id, Buffer.from(value)]));
    const entries = new Map<string, V>(rows.map(({ id, value }) => [id, deserialize(value) as V]));
    for (const [id, value] of seeds) if (!entries.has(id)) entries.set(id, value);

    this.changes.push(() => {
      const put = this.db.prepare('INSERT INTO ' + name + ' (id, value) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value');
      const remove = this.db.prepare('DELETE FROM ' + name + ' WHERE id = ?');
      for (const id of original.keys()) if (!entries.has(id)) remove.run(id);
      for (const [id, value] of entries) {
        const encoded = serialize(value);
        if (!original.get(id)?.equals(encoded)) put.run(id, encoded);
      }
    });
    return entries;
  }

  /** Photos are fetched individually and never loaded into staff list queries. */
  blobs(name: 'DonationPhotos' | 'DraftPhotos') {
    return {
      get: (id: string): Buffer | undefined => {
        const row = this.db.prepare('SELECT value FROM ' + name + ' WHERE id = ?').get(id) as { value: Uint8Array } | undefined;
        return row && Buffer.from(row.value);
      },
      set: (id: string, value: Buffer) => {
        this.db.prepare('INSERT INTO ' + name + ' (id,value) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value').run(id, value);
      },
      delete: (id: string) => { this.db.prepare('DELETE FROM ' + name + ' WHERE id=?').run(id); },
    };
  }

  transaction<T>(work: () => T | Promise<T>): Promise<T> {
    const next = this.tail.then(async () => {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const result = await work();
        for (const change of this.changes) change();
        this.db.exec('COMMIT');
        return result;
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      } finally {
        this.changes.length = 0;
      }
    });
    this.tail = next.catch(() => {});
    return next;
  }

  async close() {
    await this.tail;
    this.db.close();
  }
}
