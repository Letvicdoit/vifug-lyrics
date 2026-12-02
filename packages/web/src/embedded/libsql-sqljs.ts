/**
 * A stand-in for `@libsql/client` that runs SQLite inside the page.
 *
 * The tablet app has no server process, so the Vifug API (the same Hono app
 * the desktop and hosted copies run) executes in the web view itself, and
 * this is what its database layer talks to. It implements only what drizzle's
 * libsql driver and the code in src/api call: `execute`, `batch`,
 * `transaction`, `executeMultiple`. The engine is sql.js (SQLite compiled to
 * WebAssembly), which the web app already ships for EasyWorship imports.
 *
 * Storage: the database lives in memory and is written to IndexedDB, in one
 * piece, shortly after it changes and again when the page is hidden. The
 * first run starts from the library that ships inside the app (seed.db, the
 * same pre-seeded file the desktop installer carries).
 */
import type { Database, SqlJsStatic, SqlValue } from "sql.js";
import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";

type InValue = null | string | number | bigint | boolean | ArrayBuffer | Uint8Array | Date;
type InStatement = string | { sql: string; args?: InValue[] | Record<string, InValue> };

/** libsql's Row: array-like by index, and by column name; only names enumerate. */
type Row = Record<string, unknown> & ArrayLike<unknown>;

export interface ResultSet {
  columns: string[];
  columnTypes: string[];
  rows: Row[];
  rowsAffected: number;
  lastInsertRowid: bigint | undefined;
  toJSON(): unknown;
}

const IDB_NAME = "vifug-embedded";
const IDB_STORE = "kv";
const IDB_KEY = "database";
/** Wait this long after the last change before writing the file out. */
const SAVE_DELAY_MS = 600;

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key: string): Promise<Uint8Array | undefined> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result as Uint8Array | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(key: string, value: Uint8Array): Promise<void> {
  const db = await idb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Where the bundled starting library is served from (copied next to index.html). */
const SEED_URL = "seed.db";

async function loadDatabase(SQL: SqlJsStatic): Promise<Database> {
  let bytes = await idbGet(IDB_KEY).catch(() => undefined);
  if (!bytes || bytes.byteLength === 0) {
    const res = await fetch(new URL(SEED_URL, document.baseURI).toString());
    if (!res.ok) throw new Error(`The bundled library (seed.db) could not be loaded (${res.status}).`);
    bytes = new Uint8Array(await res.arrayBuffer());
  }
  const db = new SQL.Database(bytes);
  db.run("PRAGMA foreign_keys = ON");
  return db;
}

function toSqlValue(v: InValue | undefined): SqlValue {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "bigint") return Number(v);
  if (v instanceof Date) return v.getTime();
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  return v as SqlValue;
}

function makeRow(columns: string[], values: SqlValue[]): Row {
  const row: Record<string, unknown> = {};
  Object.defineProperty(row, "length", { value: values.length, enumerable: false });
  for (let i = 0; i < values.length; i++) {
    const v = values[i] instanceof Uint8Array ? (values[i] as Uint8Array).slice().buffer : values[i];
    Object.defineProperty(row, i, { value: v, enumerable: false });
    // A column name wins over an earlier column of the same name only if it is
    // the first one, which is what libsql does.
    if (!(columns[i] in row)) Object.defineProperty(row, columns[i], { value: v, enumerable: true });
  }
  return row as Row;
}

function isWrite(sql: string): boolean {
  return !/^\s*(select|with\s[\s\S]*?\bselect\b|explain|pragma\s+table_info|pragma\s+table_xinfo|pragma\s+foreign_key_list)/i.test(sql);
}

export interface Transaction {
  execute(stmt: InStatement): Promise<ResultSet>;
  batch(stmts: InStatement[]): Promise<ResultSet[]>;
  executeMultiple(sql: string): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(): void;
  closed: boolean;
}

export interface Client {
  execute(stmt: InStatement): Promise<ResultSet>;
  batch(stmts: InStatement[], mode?: string): Promise<ResultSet[]>;
  migrate(stmts: InStatement[]): Promise<ResultSet[]>;
  transaction(mode?: string): Promise<Transaction>;
  executeMultiple(sql: string): Promise<void>;
  sync(): Promise<unknown>;
  close(): void;
  closed: boolean;
  protocol: string;
}

export function createClient(_config?: { url?: string; authToken?: string }): Client {
  let db: Database | null = null;
  let dirty = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let saving: Promise<void> = Promise.resolve();

  const ready: Promise<Database> = (async () => {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    db = await loadDatabase(SQL);
    return db;
  })();

  /**
   * One statement at a time, in order. sql.js is a single connection, so a
   * transaction holds the queue for its whole life; statements run through it
   * jump the queue, everything else waits behind it.
   */
  let tail: Promise<unknown> = ready.catch(() => undefined);
  let txOwner: object | null = null;

  function exclusive<T>(fn: (d: Database) => T, owner?: object): Promise<T> {
    if (owner && owner === txOwner) {
      return ready.then((d) => fn(d));
    }
    const run = tail.then(async () => {
      // Wait out a transaction another caller has open.
      while (txOwner && txOwner !== owner) await new Promise((r) => setTimeout(r, 5));
      return fn(await ready);
    });
    tail = run.catch(() => undefined);
    return run;
  }

  function scheduleSave() {
    dirty = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }

  function flush(): Promise<void> {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    saving = saving.then(async () => {
      if (!dirty || !db) return;
      dirty = false;
      try {
        // Not while a transaction is half-way: that file would hold work that
        // may still be rolled back.
        while (txOwner) await new Promise((r) => setTimeout(r, 20));
        const bytes = db.export();
        // export() closes and reopens the connection, which drops its pragmas.
        db.run("PRAGMA foreign_keys = ON");
        await idbPut(IDB_KEY, bytes);
      } catch (err) {
        dirty = true;
        console.error("Could not save the library", err);
      }
    });
    return saving;
  }

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", () => void flush());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void flush();
    });
  }

  function run(d: Database, stmt: InStatement): ResultSet {
    const sql = typeof stmt === "string" ? stmt : stmt.sql;
    const args = typeof stmt === "string" ? undefined : stmt.args;
    const write = isWrite(sql);
    const before = d.getRowsModified();
    const prepared = d.prepare(sql);
    try {
      if (Array.isArray(args)) prepared.bind(args.map(toSqlValue));
      else if (args && Object.keys(args).length) {
        const named: Record<string, SqlValue> = {};
        for (const [k, v] of Object.entries(args)) {
          const key = /^[:@$]/.test(k) ? k : `:${k}`;
          named[key] = toSqlValue(v);
        }
        prepared.bind(named);
      }
      const columns = prepared.getColumnNames();
      const rows: Row[] = [];
      while (prepared.step()) rows.push(makeRow(columns, prepared.get()));
      let lastInsertRowid: bigint | undefined;
      let rowsAffected = 0;
      if (write) {
        rowsAffected = d.getRowsModified();
        void before;
        const r = d.exec("SELECT last_insert_rowid()");
        const id = r[0]?.values[0]?.[0];
        lastInsertRowid = typeof id === "number" ? BigInt(id) : undefined;
        scheduleSave();
      }
      return {
        columns,
        columnTypes: columns.map(() => ""),
        rows,
        rowsAffected,
        lastInsertRowid,
        toJSON() {
          return { columns, rows: rows.map((r) => Array.from(r)), rowsAffected, lastInsertRowid: lastInsertRowid?.toString() };
        },
      };
    } finally {
      prepared.free();
    }
  }

  const client: Client = {
    protocol: "embedded",
    closed: false,
    execute: (stmt) => exclusive((d) => run(d, stmt)),
    batch: (stmts) =>
      exclusive((d) => {
        d.run("BEGIN");
        try {
          const out = stmts.map((s) => run(d, s));
          d.run("COMMIT");
          return out;
        } catch (err) {
          try {
            d.run("ROLLBACK");
          } catch {
            /* nothing was started */
          }
          throw err;
        }
      }),
    migrate(stmts) {
      return client.batch(stmts);
    },
    async executeMultiple(sql) {
      await exclusive((d) => {
        d.exec(sql);
        scheduleSave();
      });
    },
    async transaction() {
      const owner = {};
      // Take the queue for the whole transaction.
      await exclusive((d) => {
        txOwner = owner;
        d.run("BEGIN");
      });
      let closed = false;
      const end = (sql: "COMMIT" | "ROLLBACK") =>
        exclusive((d) => {
          if (closed) return;
          closed = true;
          try {
            d.run(sql);
          } finally {
            txOwner = null;
            if (sql === "COMMIT") scheduleSave();
          }
        }, owner);
      const tx: Transaction = {
        get closed() {
          return closed;
        },
        execute: (stmt) => exclusive((d) => run(d, stmt), owner),
        batch: (stmts) => exclusive((d) => stmts.map((s) => run(d, s)), owner),
        executeMultiple: (sql) =>
          exclusive((d) => {
            d.exec(sql);
          }, owner),
        commit: () => end("COMMIT"),
        rollback: () => end("ROLLBACK"),
        close() {
          if (!closed) void end("ROLLBACK");
        },
      };
      return tx;
    },
    async sync() {
      await flush();
      return undefined;
    },
    close() {
      client.closed = true;
      void flush();
    },
  };

  // Reachable from the page so tests and a "reset library" button can use it.
  (globalThis as Record<string, unknown>).__vifugFlushDb = flush;
  return client;
}

/** Forget the stored library, so the next start begins again from seed.db. */
export async function resetEmbeddedDatabase(): Promise<void> {
  const db = await idb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
