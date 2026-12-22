// /api/reflect — Surfaces 4 reflections from the user's raw dump.
// POST { dump } → { reflections: {...} }

const Anthropic = require('@anthropic-ai/sdk').default;
const { SYSTEM_PROMPT, REFLECT_PROMPT } = require('../lib/prompts');
const { guard } = require('../lib/guard');
const { body, text, InputError, logError } = require('../lib/input');

const API_KEY = process.env.ANTHROPIC_API_KEY || process.env.Anthropic_API_Key || process.env.anthropic_api_key;
const client = new Anthropic({ apiKey: API_KEY });

module.exports = async (req, res) => {
  if (guard(req, res, { route: 'reflect', limit: 20 })) return;

  if (!API_KEY) {
    console.error('reflect: ANTHROPIC_API_KEY is not set');
    return res.status(500).json({ error: 'The server is not configured yet.' });
  }

  try {
    const input = body(req);
    const { dump } = input;
    if (!dump || typeof dump !== 'string' || dump.length < 30) {
      return res.status(400).json({ error: 'dump is required and must be at least 30 characters' });
    }

    // Cap dump size to keep total context manageable (~30K chars ≈ 7.5K tokens of input)
    const trimmedDump = text(input, 'dump');

    // Haiku 4.5 — fastest model. Reflect is structured JSON extraction + classification.
    // Sonnet was hitting Vercel's 60s hobby-tier cap on dense dumps; Haiku finishes in time.
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: REFLECT_PROMPT(trimmedDump) }],
    });

    const raw = response.content[0]?.text || '';

    // Robust JSON extraction — handles preambles, postscripts, code fences, BOM, smart quotes
    let jsonText = raw.trim();

    // 1. Strip leading BOM if present
    if (jsonText.charCodeAt(0) === 0xFEFF) jsonText = jsonText.slice(1);

    // 2. Strip code fences if present
    const fenceMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (fenceMatch) jsonText = fenceMatch[1].trim();

    // 3. Slice from first { to last } — handles preamble AND postscript
    const firstBrace = jsonText.indexOf('{');
    const lastBrace = jsonText.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      jsonText = jsonText.slice(firstBrace, lastBrace + 1);
    }

    // 4. Smart-quote normalization (rare but harmless)
    jsonText = jsonText.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");

    let reflections;
    try {
      reflections = JSON.parse(jsonText);
    } catch (e) {
      // Fallback: try once more with trailing-comma repair
      try {
        const repaired = jsonText.replace(/,(\s*[}\]])/g, '$1');
        reflections = JSON.parse(repaired);
      } catch (e2) {
        // Log the shape of the failure only. The output quotes the user's dump.
        console.error('reflect: unparseable model output', { length: raw.length, stop_reason: response.stop_reason });
        return res.status(502).json({ error: 'Vouch could not read the reflection. Try again.' });
      }
    }

    if (!reflections || typeof reflections !== 'object' || Array.isArray(reflections)) {
      console.error('reflect: model output was not an object');
      return res.status(502).json({ error: 'Vouch could not read the reflection. Try again.' });
    }
    // The UI prints this as a number.
    if (reflections.year_articulated && typeof reflections.year_articulated === 'object') {
      reflections.year_articulated.wins_count = Number(reflections.year_articulated.wins_count) || 0;
    }

    return res.status(200).json({
      reflections,
      meta: {
        model: response.model,
        usage: response.usage,
      },
    });
  } catch (err) {
    if (err instanceof InputError) return res.status(err.status).json({ error: err.message });
    logError('reflect', err);
    return res.status(500).json({ error: 'Reflection failed. Try again.' });
  }
};
