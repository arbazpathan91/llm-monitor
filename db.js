'use strict';

// db.js — SQLite persistence for LLM Monitor, using Node's built-in
// node:sqlite (no native/compiled dependency, requires Node 22.5+).
// Replaces the old in-memory array + events.jsonl: data now survives restarts
// and aggregate queries run in SQL instead of a full JS scan on every request.

const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');

const DB_FILE = process.env.VR_DB || path.join(__dirname, 'monitor.db');
const db = new DatabaseSync(DB_FILE);

db.exec(`
  CREATE TABLE IF NOT EXISTS events (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    ts       INTEGER NOT NULL,
    service  TEXT NOT NULL,
    system   TEXT,
    model    TEXT NOT NULL,
    in_tok   INTEGER NOT NULL DEFAULT 0,
    out_tok  INTEGER NOT NULL DEFAULT 0,
    cost     REAL NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_events_ts      ON events(ts);
  CREATE INDEX IF NOT EXISTS idx_events_model   ON events(model);
  CREATE INDEX IF NOT EXISTS idx_events_service ON events(service);
`);

const insertStmt = db.prepare(
  `INSERT INTO events (ts, service, system, model, in_tok, out_tok, cost) VALUES (?, ?, ?, ?, ?, ?, ?)`
);

function insertEvent(ev) {
  insertStmt.run(ev.ts, ev.service, ev.system || null, ev.model, ev.inTok || 0, ev.outTok || 0, ev.cost || 0);
}

function count() {
  return db.prepare('SELECT COUNT(*) as c FROM events').get().c;
}

// One-time import of the old events.jsonl format, so upgrading doesn't lose
// history. No-ops once the db already has rows (avoids double-importing).
function migrateFromJsonl(file) {
  if (count() > 0) return 0;
  if (!fs.existsSync(file)) return 0;
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  if (!lines.length) return 0;
  let n = 0;
  db.exec('BEGIN');
  try {
    for (const line of lines) {
      try { insertEvent(JSON.parse(line)); n++; } catch {}
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return n;
}

function round6(n) { return Math.round(n * 1e6) / 1e6; }

function stats() {
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const totals = db.prepare(
    `SELECT COALESCE(SUM(cost),0) as cost, COALESCE(SUM(in_tok),0) as inTok,
            COALESCE(SUM(out_tok),0) as outTok, COUNT(*) as reqs FROM events`
  ).get();
  const today = db.prepare(`SELECT COALESCE(SUM(cost),0) as c FROM events WHERE ts >= ?`).get(dayStart).c;
  const month = db.prepare(`SELECT COALESCE(SUM(cost),0) as c FROM events WHERE ts >= ?`).get(monthStart).c;

  const byModel = {};
  for (const r of db.prepare(
    `SELECT model, SUM(cost) as cost, COUNT(*) as reqs, SUM(in_tok) as inTok, SUM(out_tok) as outTok
     FROM events GROUP BY model`
  ).all()) {
    byModel[r.model] = { cost: r.cost, reqs: r.reqs, inTok: r.inTok, outTok: r.outTok };
  }

  const byService = {};
  for (const r of db.prepare(
    `SELECT service, SUM(cost) as cost, COUNT(*) as reqs FROM events GROUP BY service`
  ).all()) {
    byService[r.service] = { cost: r.cost, reqs: r.reqs };
  }

  const recent = db.prepare(
    `SELECT ts, service, system, model, in_tok as inTok, out_tok as outTok, cost
     FROM events ORDER BY id DESC LIMIT 30`
  ).all();

  return {
    today: round6(today), month: round6(month), all: round6(totals.cost),
    reqs: totals.reqs, inTok: totals.inTok, outTok: totals.outTok,
    byModel, byService, recent,
    monthLabel: now.toLocaleString('en-US', { month: 'short', year: 'numeric' }),
  };
}

function reset() {
  db.exec('DELETE FROM events');
}

module.exports = { insertEvent, migrateFromJsonl, count, stats, reset, DB_FILE };
