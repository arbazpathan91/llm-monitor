#!/usr/bin/env node
'use strict';

// gen.js — send fake OpenLLMetry-style OTLP spans to the monitor, so we can
// demo end-to-end without wiring up a real app.
//
//   node monitor/gen.js            # send a burst of ~10 spans
//   node monitor/gen.js --stream   # send one span every ~1.2s (live demo)

const http = require('http');

const PORT = Number(process.env.PORT) || 4318;
const SERVICES = ['checkout-bot', 'support-agent', 'doc-summarizer', 'email-drafter'];
const MODELS = [
  ['openai', 'gpt-4o'],
  ['anthropic', 'claude-opus-4-8'],
  ['anthropic', 'claude-sonnet-5'],
  ['google', 'gemini-2.5-pro'],
  ['openai', 'gpt-4o-mini'],
];
const rand = arr => arr[Math.floor(Math.random() * arr.length)];
const between = (a, b) => Math.floor(a + Math.random() * (b - a));

function span(service, system, model, inTok, outTok) {
  const end = Date.now();
  return {
    resourceSpans: [{
      resource: { attributes: [{ key: 'service.name', value: { stringValue: service } }] },
      scopeSpans: [{
        scope: { name: 'openllmetry' },
        spans: [{
          name: `${system}.chat`,
          startTimeUnixNano: String((end - between(200, 4000)) * 1e6),
          endTimeUnixNano: String(end * 1e6),
          attributes: [
            { key: 'gen_ai.system', value: { stringValue: system } },
            { key: 'gen_ai.request.model', value: { stringValue: model } },
            { key: 'gen_ai.usage.input_tokens', value: { intValue: String(inTok) } },
            { key: 'gen_ai.usage.output_tokens', value: { intValue: String(outTok) } },
          ],
        }],
      }],
    }],
  };
}

function send(payload) {
  const body = JSON.stringify(payload);
  const req = http.request({
    host: 'localhost', port: PORT, path: '/v1/traces', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
  }, res => res.resume());
  req.on('error', e => console.error('send failed:', e.message));
  req.end(body);
}

function oneSpan() {
  const service = rand(SERVICES);
  const [system, model] = rand(MODELS);
  send(span(service, system, model, between(400, 8000), between(80, 2000)));
}

if (process.argv.includes('--stream')) {
  console.log(`streaming spans to :${PORT} — Ctrl-C to stop`);
  setInterval(oneSpan, 1200);
} else {
  const n = 10;
  for (let i = 0; i < n; i++) setTimeout(oneSpan, i * 60);
  console.log(`sent ${n} spans to :${PORT}`);
}
