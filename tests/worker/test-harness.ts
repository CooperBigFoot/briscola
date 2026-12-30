import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

class FakePreparedStatement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly query: string,
    private readonly params: unknown[] = []
  ) {}

  bind(...values: unknown[]): FakePreparedStatement {
    return new FakePreparedStatement(this.db, this.query, values);
  }

  async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
    const row = this.db.prepare(this.query).get(...(this.params as never[])) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    if (col) return (row[col] as T) ?? null;
    return { ...row } as T;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }> {
    const rows = this.db.prepare(this.query).all(...(this.params as never[])) as Record<
      string,
      unknown
    >[];
    return { results: rows.map((r) => ({ ...r }) as T), success: true };
  }

  async run(): Promise<{ success: boolean; meta: { changes: number } }> {
    const res = this.db.prepare(this.query).run(...(this.params as never[]));
    return { success: true, meta: { changes: Number(res.changes ?? 0) } };
  }
}

export function createTestD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const migrationsDir = path.resolve(process.cwd(), "migrations");
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of migrationFiles) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    sqlite.exec(sql);
  }

  const db = {
    prepare(query: string) {
      return new FakePreparedStatement(sqlite, query);
    },
    async batch(stmts: FakePreparedStatement[]) {
      const results = [];
      sqlite.exec("BEGIN;");
      try {
        for (const stmt of stmts) {
          results.push(await stmt.run());
        }
        sqlite.exec("COMMIT;");
      } catch (err) {
        sqlite.exec("ROLLBACK;");
        throw err;
      }
      return results;
    },
    async exec(query: string) {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    }
  };
  return db as unknown as D1Database;
}

export class FakeSocket {
  sent: string[] = [];
  closed = false;
  closeCode: number | null = null;
  closeReason: string | null = null;
  attachment: unknown = null;
  tags: string[] = [];

  send(data: string): void {
    if (!this.closed) {
      this.sent.push(data);
    }
  }

  close(code?: number, reason?: string): void {
    this.closed = true;
    this.closeCode = code ?? 1000;
    this.closeReason = reason ?? "";
  }

  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }

  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }

  parsed<T = unknown>(): T[] {
    return this.sent.map((raw) => JSON.parse(raw) as T);
  }

  last<T = unknown>(): T | null {
    if (this.sent.length === 0) return null;
    return JSON.parse(this.sent[this.sent.length - 1]) as T;
  }
}

export class FakeDoState {
  private readonly sqlite = new DatabaseSync(":memory:");
  private readonly sockets: FakeSocket[] = [];
  alarmAt: number | null = null;
  storage: DurableObjectStorage;

  constructor() {
    this.storage = {
      sql: {
        exec: (query: string, ...bindings: unknown[]) => {
          const stmt = this.sqlite.prepare(query);
          const trimmed = query.trim().toUpperCase();
          if (trimmed.startsWith("SELECT")) {
            const rows = stmt.all(...(bindings as never[])) as Record<string, unknown>[];
            return {
              toArray: () => rows.map((r) => ({ ...r })),
              one: () => {
                if (rows.length === 0) throw new Error("No rows");
                return { ...rows[0] };
              }
            };
          }
          stmt.run(...(bindings as never[]));
          return {
            toArray: () => [],
            one: () => {
              throw new Error("No rows");
            }
          };
        }
      },
      setAlarm: async (scheduledTime: number | Date) => {
        this.alarmAt = scheduledTime instanceof Date ? scheduledTime.getTime() : scheduledTime;
      },
      getAlarm: async () => this.alarmAt,
      deleteAlarm: async () => {
        this.alarmAt = null;
      }
    } as unknown as DurableObjectStorage;
  }

  acceptWebSocket(ws: WebSocket, tags?: string[]): void {
    const socket = ws as unknown as FakeSocket;
    socket.tags = tags ?? [];
    this.sockets.push(socket);
  }

  getWebSockets(tag?: string): WebSocket[] {
    return this.sockets.filter(
      (s) => !s.closed && (!tag || s.tags.includes(tag))
    ) as unknown as WebSocket[];
  }

  getTags(ws: WebSocket): string[] {
    return (ws as unknown as FakeSocket).tags;
  }

  waitUntil(_promise: Promise<unknown>): void {}

  id = { toString: () => "test-do-id" } as DurableObjectId;
}
