#!/usr/bin/env node
'use strict';

// llm-monitor — a local OTLP receiver + live cost dashboard.
//
// Piggybacks OpenLLMetry (or any OpenTelemetry gen-ai instrumentation): point
// your app's OTLP/HTTP exporter at this server (protobuf or JSON, both work)
// and it renders a live cost dashboard of your app's real LLM usage.
// Persists to a local SQLite file (node:sqlite, Node 22.5+ — no compiled
// native dependency). Local only, nothing leaves your machine.
//
//   node server.js                    # listens on :4318 (standard OTLP/HTTP)
//   OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 in your app

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const protobuf = require('protobufjs');
const PRICING = require('./pricing');
const db = require('./db');

// Load the minimal OTLP proto so we can decode binary (protobuf) exports,
// which is what most OpenTelemetry exporters send by default.
let OTLPRequest = null;
try {
  OTLPRequest = protobuf.loadSync(path.join(__dirname, 'otlp.proto')).lookupType('otlpmin.ExportTraceServiceRequest');
} catch (e) { console.log('  ⚠️  could not load otlp.proto — protobuf disabled:', e.message); }

function decodeProtobuf(buf) {
  const msg = OTLPRequest.decode(buf);
  // longs:Number keeps token counts + nanosecond timestamps as plain numbers;
  // arrays:true so repeated fields are always arrays (matches the JSON shape).
  return OTLPRequest.toObject(msg, { longs: Number, defaults: false, arrays: true });
}

const PORT = Number(process.env.PORT) || 4318;
const LEGACY_JSONL = process.env.VR_EVENTS || path.join(__dirname, 'events.jsonl');
const PUBLIC = path.join(__dirname, 'public');

// One-time import from the old in-memory/JSONL format, if this is an upgrade
// and the new SQLite db is still empty.
const migrated = db.migrateFromJsonl(LEGACY_JSONL);

// ---- OTLP span parsing ----
function attrMap(attrs) {
  const m = {};
  for (const a of attrs || []) {
    const v = a.value || {};
    m[a.key] = v.stringValue !== undefined ? v.stringValue
      : v.intValue !== undefined ? Number(v.intValue)
      : v.doubleValue !== undefined ? v.doubleValue
      : v.boolValue;
  }
  return m;
}
const pick = (m, keys) => { for (const k of keys) if (m[k] !== undefined) return m[k]; };

function vendorFromModel(model) {
  const id = String(model).toLowerCase();
  if (/opus|sonnet|haiku|claude|fable|mythos/.test(id)) return 'anthropic';
  if (/gpt|o1|o3|o4|chat-latest/.test(id)) return 'openai';
  if (/gemini/.test(id)) return 'google';
  if (/grok/.test(id)) return 'xai';
  if (/deepseek/.test(id)) return 'deepseek';
  return 'other';
}

function ingest(payload) {
  let n = 0;
  for (const rs of payload.resourceSpans || []) {
    const rattr = attrMap(rs.resource && rs.resource.attributes);
    const service = rattr['service.name'] || 'unknown-app';
    for (const ss of rs.scopeSpans || rs.instrumentationLibrarySpans || []) {
      for (const sp of ss.spans || []) {
        const a = attrMap(sp.attributes);
        const model = pick(a, ['gen_ai.request.model', 'gen_ai.response.model', 'llm.request.model', 'llm.response.model']);
        if (!model) continue; // not an LLM span
        const inTok = Number(pick(a, ['gen_ai.usage.input_tokens', 'gen_ai.usage.prompt_tokens', 'llm.usage.prompt_tokens']) || 0);
        const outTok = Number(pick(a, ['gen_ai.usage.output_tokens', 'gen_ai.usage.completion_tokens', 'llm.usage.completion_tokens']) || 0);
        const cacheTok = Number(pick(a, ['gen_ai.usage.cache_read_input_tokens']) || 0);
        const system = pick(a, ['gen_ai.system', 'llm.system']) || vendorFromModel(model);
        const p = PRICING.priceFor(model);
        const cost = PRICING.costOf({ input: inTok, output: outTok, cacheRead: cacheTok }, p);
        const tsNano = sp.endTimeUnixNano || sp.startTimeUnixNano;
        const ts = tsNano ? Math.round(Number(tsNano) / 1e6) : Date.now();
        db.insertEvent({ ts, service, system, model, inTok, outTok, cost: round6(cost) });
        n++;
      }
    }
  }
  return n;
}
function round6(n) { return Math.round(n * 1e6) / 1e6; }

// ---- HTTP ----
const STATIC = {
  '/': ['public/dashboard.html', 'text/html'],
  '/dashboard.js': ['public/dashboard.js', 'text/javascript'],
  '/dashboard.css': ['public/dashboard.css', 'text/css'],
  '/receipt.js': ['public/receipt.js', 'text/javascript'],
};

function readBody(req, cb) {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    let buf = Buffer.concat(chunks);
    if ((req.headers['content-encoding'] || '').includes('gzip')) {
      try { buf = zlib.gunzipSync(buf); } catch {}
    }
    cb(buf);
  });
}

const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];

  // OTLP traces endpoint (also accept the exact OTLP path). Accepts both
  // OTLP/HTTP encodings: protobuf (application/x-protobuf, the common default)
  // and JSON (application/json). Both feed the same ingest() path.
  if (req.method === 'POST' && (u === '/v1/traces' || u === '/otlp/v1/traces')) {
    const ct = req.headers['content-type'] || '';
    const isProto = ct.includes('protobuf');
    readBody(req, buf => {
      try {
        if (isProto) {
          if (!OTLPRequest) throw new Error('protobuf schema not loaded');
          const n = ingest(decodeProtobuf(buf));
          if (n) console.log(`  + ${n} LLM span(s)  [protobuf]  (total ${db.count()})`);
        } else {
          const n = ingest(JSON.parse(buf.toString('utf8') || '{}'));
          if (n) console.log(`  + ${n} LLM span(s)  [json]  (total ${db.count()})`);
        }
      } catch (e) { console.log(`  ${isProto ? 'protobuf' : 'json'} parse error:`, e.message); }
      // Reply in the same encoding the client sent (empty success response).
      if (isProto) { res.writeHead(200, { 'content-type': 'application/x-protobuf' }); res.end(Buffer.alloc(0)); }
      else { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); }
    });
    return;
  }

  // OTLP metrics/logs endpoints. Traceloop (and other OpenLLMetry SDKs)
  // periodically export these signal types too, not just traces — we only
  // care about spans for pricing, but without a handler here the exporter
  // hits a 404 and the host app logs "Failed to export metrics/logs batch"
  // on a timer, forever. Accept and discard, same shape as the traces reply.
  if (req.method === 'POST' && (u === '/v1/metrics' || u === '/v1/logs')) {
    readBody(req, () => {
      const isProto = (req.headers['content-type'] || '').includes('protobuf');
      if (isProto) { res.writeHead(200, { 'content-type': 'application/x-protobuf' }); res.end(Buffer.alloc(0)); }
      else { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); }
    });
    return;
  }

  // Traceloop-compatible image-upload stub. Some OpenLLMetry instrumentors
  // (e.g. the Gemini one) always try to upload multimodal image content to a
  // Traceloop-cloud-shaped endpoint on the configured api_endpoint, even when
  // self-hosted — with nothing here to answer, the caller's app logs a
  // background JSONDecodeError on every image-containing call. We don't want
  // or need the images (this is a cost dashboard, not a trace viewer), so we
  // just answer both steps of that handshake and discard the body.
  const IMAGE_URL_RE = /^\/v2\/traces\/[^/]+\/spans\/[^/]+\/images$/;
  const IMAGE_UPLOAD_RE = /^\/v2\/traces\/[^/]+\/spans\/[^/]+\/images\/upload$/;

  if (req.method === 'POST' && IMAGE_URL_RE.test(u)) {
    readBody(req, () => {
      const host = req.headers.host || `localhost:${PORT}`;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ url: `http://${host}${u}/upload` }));
    });
    return;
  }

  if (req.method === 'POST' && IMAGE_UPLOAD_RE.test(u)) {
    readBody(req, () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    });
    return;
  }

  if (req.method === 'GET' && u === '/api/stats') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(db.stats()));
  }

  if (req.method === 'POST' && u === '/api/reset') {
    db.reset();
    res.writeHead(200); return res.end('{}');
  }

  const s = STATIC[u];
  if (req.method === 'GET' && s) {
    fs.readFile(path.join(__dirname, s[0]), (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': s[1] }); res.end(data);
    });
    return;
  }

  res.writeHead(404); res.end('not found');
});

server.listen(PORT, () => {
  console.log(`\n  📡 llm-monitor listening on http://localhost:${PORT}`);
  console.log(`     OTLP traces:  POST http://localhost:${PORT}/v1/traces  (protobuf + json)`);
  console.log(`     Dashboard:    http://localhost:${PORT}/`);
  console.log(`     Storage:      ${db.DB_FILE}`);
  if (migrated) console.log(`     Migrated ${migrated} event(s) from the old events.jsonl.`);
  console.log(`     ${db.count()} stored event(s). Ctrl-C to stop.\n`);
});
