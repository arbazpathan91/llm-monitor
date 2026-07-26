// pricing.js — model price table, in USD per 1,000,000 tokens.
// Universal module: works as a browser <script> (sets window.VR_PRICING)
// and as a Node require() (module.exports). One source of truth for both.
//
// Verified against vendor sources on 2026-07-23:
//   Anthropic — platform.claude.com/docs/en/about-claude/pricing (official, exact)
//   Google    — ai.google.dev/gemini-api/docs/pricing (official, exact)
//   OpenAI    — developers.openai.com/api/docs/pricing (official) + cross-referenced aggregators
//   xAI / DeepSeek — aggregator sources only (no official page fetched); lower confidence
//
// Anthropic Sonnet 5 is on introductory pricing ($2/$10) through 2026-08-31,
// then steps up to $3/$15 — update the 'sonnet-5' entry after that date.
// Prices change often. Re-verify periodically; this is not authoritative billing data.
//
// Matching is by lowercased substring against the model id, first match wins —
// entries MUST be ordered most-specific first within each vendor block, since
// e.g. "gpt-4o-mini" also contains "gpt-4o", and "gemini-3.5-flash-lite" also
// contains "flash". Generic per-vendor fallbacks go last in each block.
(function (root, factory) {
  const mod = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = mod;
  if (root) root.VR_PRICING = mod;
})(typeof window !== 'undefined' ? window : null, function () {
  const PRICING = [
    // match, label, input $/M, output $/M, cacheRead mult (of input), cacheWrite mult (of input, 5m tier)

    // ── Anthropic — official pricing, exact ──────────────────────────────
    // Opus 4.5–4.8 share one price; each point version listed explicitly so
    // "opus-4-8" can't fall through to the legacy "opus-4" ($15/$75) entry.
    { match: 'fable-5',      label: 'Claude Fable 5',   in: 10, out: 50, cacheRead: 0.1, cacheWrite: 1.25 },
    { match: 'mythos-5',     label: 'Claude Mythos 5',  in: 10, out: 50, cacheRead: 0.1, cacheWrite: 1.25 },
    { match: 'opus-4-8',     label: 'Claude Opus 4.8',  in: 5,  out: 25, cacheRead: 0.1, cacheWrite: 1.25 },
    { match: 'opus-4-7',     label: 'Claude Opus 4.7',  in: 5,  out: 25, cacheRead: 0.1, cacheWrite: 1.25 },
    { match: 'opus-4-6',     label: 'Claude Opus 4.6',  in: 5,  out: 25, cacheRead: 0.1, cacheWrite: 1.25 },
    { match: 'opus-4-5',     label: 'Claude Opus 4.5',  in: 5,  out: 25, cacheRead: 0.1, cacheWrite: 1.25 },
    { match: 'opus-4-1',     label: 'Claude Opus 4.1',  in: 15, out: 75, cacheRead: 0.1, cacheWrite: 1.25 }, // deprecated
    { match: '3-opus',       label: 'Claude 3 Opus',    in: 15, out: 75, cacheRead: 0.1, cacheWrite: 1.25 }, // legacy
    { match: 'opus-4',       label: 'Claude Opus 4',    in: 15, out: 75, cacheRead: 0.1, cacheWrite: 1.25 }, // retired base 4 (bare, no point version)
    { match: 'opus',         label: 'Claude Opus 4.8',  in: 5,  out: 25, cacheRead: 0.1, cacheWrite: 1.25 }, // unmatched opus fallback
    { match: 'sonnet-5',     label: 'Claude Sonnet 5',  in: 2,  out: 10, cacheRead: 0.1, cacheWrite: 1.25 }, // intro price thru 2026-08-31 (then $3/$15)
    { match: 'sonnet-4',     label: 'Claude Sonnet 4.x', in: 3, out: 15, cacheRead: 0.1, cacheWrite: 1.25 },
    { match: 'sonnet',       label: 'Claude Sonnet',    in: 3,  out: 15, cacheRead: 0.1, cacheWrite: 1.25 }, // unmatched fallback
    { match: 'haiku-3-5',    label: 'Claude Haiku 3.5', in: 0.8, out: 4, cacheRead: 0.1, cacheWrite: 1.25 }, // retired
    { match: 'haiku',        label: 'Claude Haiku 4.5', in: 1,  out: 5,  cacheRead: 0.1, cacheWrite: 1.25 }, // unmatched fallback
    { match: 'claude',       label: 'Claude',           in: 3,  out: 15, cacheRead: 0.1, cacheWrite: 1.25 }, // unmatched legacy fallback

    // ── OpenAI — official pricing where fetched, else cross-referenced aggregators ──
    { match: 'gpt-5.6-sol',   label: 'GPT-5.6 Sol',     in: 5,    out: 30,  cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5.6-terra', label: 'GPT-5.6 Terra',   in: 2.5,  out: 15,  cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5.6-luna',  label: 'GPT-5.6 Luna',    in: 1,    out: 6,   cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5.5-pro',   label: 'GPT-5.5 Pro',     in: 30,   out: 180, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5.5',       label: 'GPT-5.5',         in: 5,    out: 30,  cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5.4-pro',   label: 'GPT-5.4 Pro',     in: 30,   out: 180, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5.4-mini',  label: 'GPT-5.4 Mini',    in: 0.75, out: 4.5, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5.4-nano',  label: 'GPT-5.4 Nano',    in: 0.2,  out: 1.25, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5.4',       label: 'GPT-5.4',         in: 2.5,  out: 15,  cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5.3-codex', label: 'GPT-5.3 Codex',   in: 1.75, out: 14,  cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-5',         label: 'GPT-5',           in: 1.25, out: 10,  cacheRead: 0.1, cacheWrite: 1 }, // generic/older gpt-5.x
    { match: 'chat-latest',   label: 'ChatGPT latest',  in: 5,    out: 30,  cacheRead: 0.1, cacheWrite: 1 },
    { match: 'o4-mini',       label: 'o4-mini',         in: 1.10, out: 4.40, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'o3-mini',       label: 'o3-mini',         in: 1.10, out: 4.40, cacheRead: 0.1, cacheWrite: 1 }, // approx, unconfirmed
    { match: 'o3',            label: 'o3',              in: 2,    out: 8,   cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gpt-4.1-mini',  label: 'GPT-4.1 Mini',    in: 0.4,  out: 1.6, cacheRead: 0.1, cacheWrite: 1 }, // legacy, likely stable
    { match: 'gpt-4.1-nano',  label: 'GPT-4.1 Nano',    in: 0.1,  out: 0.4, cacheRead: 0.1, cacheWrite: 1 }, // legacy, likely stable
    { match: 'gpt-4.1',       label: 'GPT-4.1',         in: 2,    out: 8,   cacheRead: 0.1, cacheWrite: 1 }, // legacy, likely stable
    { match: 'gpt-4o-mini',   label: 'GPT-4o Mini',     in: 0.15, out: 0.6, cacheRead: 0.1, cacheWrite: 1 }, // legacy, likely stable
    { match: 'gpt-4o',        label: 'GPT-4o',          in: 2.5,  out: 10,  cacheRead: 0.1, cacheWrite: 1 }, // legacy, likely stable
    { match: 'gpt-3.5',       label: 'GPT-3.5 Turbo',   in: 0.5,  out: 1.5, cacheRead: 0.1, cacheWrite: 1 }, // legacy
    { match: 'gpt',           label: 'GPT',             in: 2.5,  out: 10,  cacheRead: 0.1, cacheWrite: 1 }, // unmatched fallback

    // ── Google Gemini — official pricing (ai.google.dev), ≤200k-token tier where tiered ──
    { match: 'gemini-3.6-flash',      label: 'Gemini 3.6 Flash',      in: 1.5,  out: 7.5, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', in: 0.3,  out: 2.5, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gemini-3.5-flash',      label: 'Gemini 3.5 Flash',      in: 1.5,  out: 9,   cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', in: 0.25, out: 1.5, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gemini-3.1-pro',        label: 'Gemini 3.1 Pro',        in: 2,    out: 12,  cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gemini-2.5-pro',        label: 'Gemini 2.5 Pro',        in: 1.25, out: 10,  cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite', in: 0.1,  out: 0.4, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gemini-2.5-flash',      label: 'Gemini 2.5 Flash',      in: 0.3,  out: 2.5, cacheRead: 0.1, cacheWrite: 1 },
    // "flash"/"flash-lite" alone are ambiguous across vendors (e.g. DeepSeek's
    // "v4-flash") — scope these fallbacks to ids that actually contain "gemini".
    { match: /gemini.*flash-lite/, label: 'Gemini Flash-Lite', in: 0.3,  out: 2.5, cacheRead: 0.1, cacheWrite: 1 },
    { match: /gemini.*flash/,      label: 'Gemini Flash',      in: 1.5,  out: 7.5, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'gemini',                label: 'Gemini',                in: 1.25, out: 10,  cacheRead: 0.1, cacheWrite: 1 }, // unmatched fallback

    // ── xAI Grok — aggregator sources, lower confidence ──────────────────
    { match: 'grok-4.5',      label: 'Grok 4.5',      in: 2,    out: 6,   cacheRead: 0.1, cacheWrite: 1 },
    { match: 'grok-4.3',      label: 'Grok 4.3',      in: 1.25, out: 2.5, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'grok-4.1-fast', label: 'Grok 4.1 Fast', in: 0.2,  out: 0.5, cacheRead: 0.1, cacheWrite: 1 },
    { match: 'grok-build',    label: 'Grok Build',    in: 1,    out: 2,   cacheRead: 0.1, cacheWrite: 1 },
    { match: 'grok',          label: 'Grok',          in: 1.25, out: 2.5, cacheRead: 0.1, cacheWrite: 1 }, // unmatched fallback

    // ── DeepSeek — aggregator sources, lower confidence ──────────────────
    { match: 'deepseek-v4-flash', label: 'DeepSeek V4 Flash', in: 0.14, out: 0.28, cacheRead: 0.02, cacheWrite: 1 },
    { match: 'deepseek-v4-pro',   label: 'DeepSeek V4 Pro',   in: 1.74, out: 3.48, cacheRead: 0.1,  cacheWrite: 1 },
    { match: 'deepseek-r1',       label: 'DeepSeek R1',       in: 0.55, out: 2.19, cacheRead: 0.1,  cacheWrite: 1 },
    { match: 'deepseek',          label: 'DeepSeek',          in: 0.28, out: 0.42, cacheRead: 0.1,  cacheWrite: 1 }, // unmatched fallback (v3.2-tier)
  ];
  const FALLBACK = { label: 'Model', in: 5, out: 15, cacheRead: 0.1, cacheWrite: 1.25 };

  // match is a lowercased substring, or a RegExp for cases where a plain
  // substring would be ambiguous across vendors/versions (see the Gemini
  // flash entries below).
  function matches(id, m) { return m instanceof RegExp ? m.test(id) : id.includes(m); }

  function priceFor(modelId) {
    const id = (modelId || '').toLowerCase();
    return PRICING.find(p => matches(id, p.match)) || { ...FALLBACK, label: modelId || 'Model' };
  }

  // tokens: {input, output, cacheRead, cacheWrite} -> cost in USD
  function costOf(tokens, p) {
    const M = 1000000;
    return (
      (tokens.input || 0) * p.in / M +
      (tokens.output || 0) * p.out / M +
      (tokens.cacheRead || 0) * p.in * p.cacheRead / M +
      (tokens.cacheWrite || 0) * p.in * p.cacheWrite / M
    );
  }

  return { priceFor, costOf, PRICING };
});
