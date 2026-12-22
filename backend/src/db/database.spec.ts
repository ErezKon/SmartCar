import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import initSqlJs from 'sql.js';

const paths = vi.hoisted(() => ({ db: '' }));
vi.mock('../config/env', () => ({ env: { get DATABASE_PATH() { return paths.db; } } }));
vi.mock('../utils/logger', () => ({ logger: { info: vi.fn() } }));

import { closeDatabase, getDatabase, saveDatabase } from './database';

// Bytes 18-19 of a SQLite file: 1,1 = rollback journal, 2,2 = WAL
const journalBytes = () => [...fs.readFileSync(paths.db).subarray(18, 20)];

describe('database journal mode', () => {
  let dir: string;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartcar-db-'));
    paths.db = path.join(dir, 'test.db');

    // A database written by an older version, which used WAL
    const SQL = await initSqlJs();
    const old = new SQL.Database();
    old.run('PRAGMA journal_mode = WAL');
    old.run("CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('kept')");
    fs.writeFileSync(paths.db, Buffer.from(old.export()));
    old.close();
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(dir, { recursive: true });
  });

  it('converts an existing WAL file, which would leak memory on every save', async () => {
    expect(journalBytes()).toEqual([2, 2]);

    const db = await getDatabase();
    saveDatabase();

    expect(journalBytes()).toEqual([1, 1]);
    expect(db.exec('SELECT v FROM t')[0].values).toEqual([['kept']]);
  });
});
