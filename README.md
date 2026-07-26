# 📡 LLM Monitor

**A local, live cost dashboard for your app's real LLM usage — self-hosted, nothing leaves your machine.**

Point your app's OpenTelemetry exporter at it, and watch what your AI features actually cost, in real time: spend today, spend this month, cost by model, cost by service, a live request feed, and a shareable monthly "app receipt."

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22.5-brightgreen)](https://nodejs.org)

---

## Why this exists

Every AI-powered app needs to know what its LLM calls actually cost. The existing tools for this (Helicone, Langfuse, and friends) are good — but they're cloud products: you sign up, get an API key, and your prompts flow through someone else's servers.

**LLM Monitor takes the opposite bet: it's local-first, by design.**

| | LLM Monitor | Typical cloud LLM observability tool |
|---|---|---|
| Where your data goes | Nowhere — stays on your machine | Their servers |
| Setup | `node server.js`, point your exporter at it | Sign up, get an API key |
| Cost | Free, self-hosted | Freemium → paid at scale |
| Best for | Local dev, compliance-sensitive teams, anyone who'd rather not ship prompts to a third party | Persistent team dashboards, advanced analytics |

It piggybacks on [OpenLLMetry](https://github.com/traceloop/openllmetry) (or any OpenTelemetry gen-ai instrumentation) — your app auto-instruments its own LLM calls, and this server just receives the resulting OTLP spans, prices them, and renders them.

## Try it in 30 seconds (no real app needed)

> **Requires Node 22.5+.** It uses the built-in `node:sqlite` — no native/compiled
> dependency, no `node-gyp`, no build step.

```bash
git clone https://github.com/arbazpathan91/llm-monitor.git && cd llm-monitor
npm install
node server.js          # terminal 1 — listens on :4318
node gen.js --stream    # terminal 2 — fakes live LLM spans across a few apps
open http://localhost:4318/
```

You'll see the dashboard fill in live: a spend counter easing upward, a cost breakdown by model and by service, a scrolling feed of requests, and a receipt-style monthly summary you can screenshot.

### Or run it with Docker

Prefer not to have Node installed, or want to self-host this on a real
server for a team rather than just your own laptop? There's a `Dockerfile`
and `docker-compose.yml`:

```bash
docker compose up -d --build
open http://localhost:4318/
```

> **Mount a volume, or your data disappears on every restart.** The
> `docker-compose.yml` already does this (a named volume at `/data`), but if
> you run the image directly with `docker run`, you must add
> `-v llm-monitor-data:/data` yourself — the container filesystem is
> otherwise ephemeral, and recreating the container silently wipes history.
> This was tested both ways: with the volume, data survives a full
> `docker rm` + recreate; without it, it doesn't.

Want the same "watch it tick up" demo as the local Quick Start, without a
real app? Run the fake-span generator *inside* the running container (so it
talks to its own localhost, not a separate one):

```bash
docker compose exec monitor node gen.js --stream
```

## Wire up a real app

**Python (OpenLLMetry):**
```python
from traceloop.sdk import Traceloop

Traceloop.init(
    app_name="my-app",
    api_endpoint="http://localhost:4318",
    telemetry_enabled=False,
)
# your normal OpenAI / Anthropic / Gemini calls are now auto-instrumented —
# no other code changes needed
```
Call this once, early — after your own app's config/`.env` loading is fine.

**Node (OpenLLMetry):**
```js
const traceloop = require('@traceloop/node-server-sdk');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-proto');

traceloop.initialize({
  appName: 'my-app',
  disableBatch: true,
  telemetryEnabled: false,
  exporter: new OTLPTraceExporter({ url: 'http://localhost:4318/v1/traces' }),
});
// must run before you require()/import your LLM SDK
```
A complete working example lives in the sibling `gemini-app/` project — see
its `instrument.js`.

Using Gemini? Check **[Troubleshooting](#troubleshooting)** below before you
debug anything — there's a common silent-failure gotcha on both languages.

## Troubleshooting

**Python + Gemini: no spans showing up.** `traceloop-sdk`'s Gemini
instrumentor only supports the **new** `google-genai` SDK (`from google
import genai`), not the older `google-generativeai` package (`import
google.generativeai as genai`) — there's no version of the old one that
works. Run `pip show google-generativeai` — if that resolves, you're on the
unsupported SDK. Look for `ERROR:root:Error initializing Gemini instrumentor:
No module named 'google.genai'` at startup; it's easy to miss. Migration:

```python
# before (unsupported)
import google.generativeai as genai
genai.configure(api_key=API_KEY)
model = genai.GenerativeModel(model_name)
response = model.generate_content([prompt, {"mime_type": mime, "data": image_bytes}])

# after (supported)
from google import genai
from google.genai import types
client = genai.Client(api_key=API_KEY)
response = client.models.generate_content(
    model=model_name,
    contents=[prompt, types.Part.from_bytes(data=image_bytes, mime_type=mime)],
)
```

**Node + Gemini: no spans showing up.** Same root issue as above, Node side:
`@traceloop/instrumentation-google-generativeai` only supports `@google/genai
>=1.0.0 <2.0.0`. npm installs 2.x by default, which silently emits nothing.
Pin `@google/genai@^1`.

**Python: `pip` prints dependency conflicts after installing
`traceloop-sdk`.** It has no per-provider extras, so it always pulls in
instrumentation for ~30 providers you probably don't use, and it upgrades
`protobuf` past what some Google client libraries pin. Harmless in our
testing — imports and calls still worked — but expect the warnings and a
heavier `site-packages` than you'd expect for one provider.

**Image-containing (multimodal) calls, background upload errors, 404s on
metrics/logs export:** already handled — this server answers those OTLP
signal types and Traceloop's image-upload handshake itself, so there's
nothing to configure. See [Endpoints](#endpoints) if you're curious how.

## What it shows

- **Spend today** (a live, easing ticker) and **spend this month**
- Requests, tokens in/out
- Cost **by model** and **by app/service**
- A **live request feed** as calls come in
- A shareable **monthly app receipt** — "what did our AI features cost this month," in a format worth screenshotting

## How it works

```
your app  →  OpenLLMetry (auto-instruments the LLM SDK call)
          →  OTLP/HTTP export (protobuf or JSON)
          →  llm-monitor  →  SQLite  →  live dashboard
```

Both common OTLP/HTTP encodings are accepted out of the box: **protobuf**
(`application/x-protobuf`, what most exporters default to — decoded via a
minimal bundled schema in `otlp.proto` using `protobufjs`) and **JSON**
(`application/json`).

## Storage

Events persist to a local SQLite file, `monitor.db` (override with `VR_DB`).
**Data survives restarts** — aggregates (today/month/by-model/by-service) run
as SQL queries, not a full in-memory scan on every dashboard poll.

## Pricing

`pricing.js` covers Anthropic (Fable 5, Opus 4.5–4.8, Sonnet 4/5, Haiku
3.5/4.5), OpenAI (GPT-5.6/5.5/5.4/5, o3/o4-mini, GPT-4.1/4o legacy), Google
Gemini (3.6/3.5/3.1/2.5 Flash & Pro tiers), xAI Grok, and DeepSeek.

Verified 2026-07-23: Anthropic and Google rates are from official pricing
docs (exact, including cache-write/cache-read multipliers); OpenAI is
official + cross-referenced; xAI/DeepSeek are aggregator-sourced (lower
confidence — no official pricing page was available to check against).
**Re-verify periodically** — vendors change prices often, and Claude Sonnet 5
specifically steps from $2/$10 to $3/$15 per million tokens on 2026-09-01.

Pull requests updating `pricing.js` with corrected or newer rates are very
welcome — this table is the kind of thing that goes stale fast, and it's
meant to be community-maintained.

## Honest limitations

This is a young project — here's what it doesn't do yet:

- **Single SQLite file** — great for local/single-machine use; not a
  distributed time-series store (no downsampling, no retention policy).
- **Single node, no auth, no PII handling** — this is a local dev tool, not
  something to expose on the open internet as-is.
- **gRPC OTLP isn't supported** — HTTP only (protobuf + JSON). Most SDKs
  default to HTTP, so this covers the common case.
- **xAI and DeepSeek pricing is aggregator-sourced**, not verified against an
  official page.

## Roadmap

- [ ] Hosted/team mode (persistence + multi-user access, for teams who outgrow "run it on your laptop")
- [ ] Budget alerts (e.g. Slack ping when daily spend crosses a threshold)
- [ ] Broader provider coverage as new frontier models ship
- [ ] gRPC OTLP support

## Endpoints

| Endpoint | Purpose |
|---|---|
| `POST /v1/traces` | OTLP/HTTP traces in (protobuf or JSON) — this is the data that powers the dashboard |
| `POST /v1/metrics`, `POST /v1/logs` | Accepted and discarded — some SDKs export these too; we only need traces |
| `POST /v2/traces/:id/spans/:id/images[/upload]` | Traceloop's image-upload handshake, stubbed out — we don't store images |
| `GET /api/stats` | Aggregated JSON behind the dashboard |
| `POST /api/reset` | Clear all stored events |
| `GET /` | The dashboard |

## Contributing

Issues and PRs welcome — especially pricing corrections, additional model
coverage, and reports of OTLP payloads this doesn't parse correctly yet.

## License

MIT — see [LICENSE](LICENSE).
