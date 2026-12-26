import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveProjectDir } from './workspace.ts';

export interface TableSchema {
  name: string;
  rowCount: number;
  columns: Array<{
    cid: number;
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
    pk: number;
  }>;
  foreignKeys: Array<{
    table: string;
    from: string;
    to: string;
  }>;
  indexes: Array<{
    name: string;
    unique: number;
  }>;
}

export interface QueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  durationMs: number;
  changes?: number;
  warning?: string;
}

function openProjectDb(projectId: string): DatabaseSync {
  const projectDir = resolveProjectDir(projectId);
  const ccDir = path.join(projectDir, '.chordcode');
  fs.mkdirSync(ccDir, { recursive: true });
  const dbPath = path.join(ccDir, 'workspace.db');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  ensureSampleSchema(db);
  return db;
}

function ensureSampleSchema(db: DatabaseSync): void {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all() as Array<{ name: string }>;

  if (tables.length > 0) return;

  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL DEFAULT 'Engineer',
      created_at TEXT NOT NULL
    );

    CREATE TABLE projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      language TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      owner_id INTEGER NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id)
    );

    CREATE TABLE tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Normal',
      status TEXT NOT NULL DEFAULT 'Open',
      assignee_id INTEGER,
      FOREIGN KEY (project_id) REFERENCES projects(id),
      FOREIGN KEY (assignee_id) REFERENCES users(id)
    );

    CREATE TABLE deployments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      environment TEXT NOT NULL,
      version TEXT NOT NULL,
      deployed_at TEXT NOT NULL,
      result TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id)
    );

    CREATE INDEX idx_tasks_project ON tasks(project_id);
    CREATE INDEX idx_deployments_project ON deployments(project_id);

    INSERT INTO users (name, email, role, created_at) VALUES
      ('Aarav Rao', 'aarav@chord.dev', 'Lead Architect', '2026-09-12'),
      ('Maya Lin', 'maya@chord.dev', 'Systems Engineer', '2026-10-03'),
      ('Liam Patel', 'liam@chord.dev', 'Frontend Lead', '2026-10-19'),
      ('Sofia Novak', 'sofia@chord.dev', 'QA Engineer', '2026-11-02');

    INSERT INTO projects (name, language, status, owner_id) VALUES
      ('ChordCode Core', 'TypeScript', 'Active', 1),
      ('Runtime Bridge', 'Python', 'Active', 2),
      ('Release Portal', 'JavaScript', 'Staging', 3);

    INSERT INTO tasks (project_id, title, priority, status, assignee_id) VALUES
      (1, 'Wire real terminal history persistence', 'High', 'Done', 1),
      (1, 'Add responsive device frames to preview', 'Normal', 'In Progress', 3),
      (2, 'Detect installed JDK and Maven versions', 'High', 'Open', 2),
      (2, 'Benchmark SQLite schema inspector', 'Low', 'Done', 2),
      (3, 'Add CSV export to Database Studio', 'Normal', 'In Progress', 4);

    INSERT INTO deployments (project_id, environment, version, deployed_at, result) VALUES
      (1, 'Production', '1.4.0', '2026-12-20 14:22', 'Succeeded'),
      (1, 'Staging', '1.4.1', '2026-12-24 09:10', 'Succeeded'),
      (2, 'Staging', '0.9.3', '2026-12-25 18:05', 'Failed');
  `);
}

export function getDatabaseSchema(projectId: string): TableSchema[] {
  const db = openProjectDb(projectId);
  try {
    const rawTables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as Array<{ name: string }>;

    return rawTables.map((t) => {
      const safeName = `"${t.name.replace(/"/g, '""')}"`;
      const columns = db.prepare(`PRAGMA table_info(${safeName})`).all() as TableSchema['columns'];
      const foreignKeys = db.prepare(`PRAGMA foreign_key_list(${safeName})`).all() as TableSchema['foreignKeys'];
      const indexes = db.prepare(`PRAGMA index_list(${safeName})`).all() as TableSchema['indexes'];
      const countRow = db.prepare(`SELECT COUNT(*) AS count FROM ${safeName}`).get() as { count: number };
      return {
        name: t.name,
        rowCount: Number(countRow?.count ?? 0),
        columns,
        foreignKeys,
        indexes,
      };
    });
  } finally {
    db.close();
  }
}

export function executeSql(projectId: string, sql: string, confirmDestructive = false): QueryResult {
  const trimmed = sql.trim();
  if (!trimmed) {
    throw new Error('SQL statement cannot be empty.');
  }

  const isDestructive = /\b(DROP|TRUNCATE)\b/i.test(trimmed) || (/\bDELETE\s+FROM\b/i.test(trimmed) && !/\bWHERE\b/i.test(trimmed));
  if (isDestructive && !confirmDestructive) {
    return {
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: 0,
      warning: 'This statement performs a destructive change (DROP, TRUNCATE, or unfiltered DELETE). Confirm to run it.',
    };
  }

  const db = openProjectDb(projectId);
  const start = Date.now();
  try {
    const stripped = trimmed.replace(/^(?:\s*--[^\n]*\n|\s*\/\*[\s\S]*?\*\/\s*)*/g, '').trim();
    const isSelectLike = /^(SELECT|PRAGMA|EXPLAIN|WITH)\b/i.test(stripped);
    if (isSelectLike) {
      const rows = db.prepare(trimmed).all() as Array<Record<string, unknown>>;
      const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
      return {
        columns,
        rows: rows.slice(0, 500),
        rowCount: rows.length,
        durationMs: Date.now() - start,
      };
    }

    const result = db.prepare(trimmed).run();
    return {
      columns: ['changes', 'lastInsertRowid'],
      rows: [{ changes: Number(result.changes), lastInsertRowid: Number(result.lastInsertRowid) }],
      rowCount: 1,
      changes: Number(result.changes),
      durationMs: Date.now() - start,
    };
  } finally {
    db.close();
  }
}
