// /api/generate — Generates the chosen artifact (5 types).
// POST { dump, type, reflections?, jd?, feedback?, target_level?, sponsor?, ask?, targets? }
//   → { artifact: markdown, frame, meta }

const Anthropic = require('@anthropic-ai/sdk').default;
const { SYSTEM_PROMPT, ARTIFACT_PROMPTS } = require('../lib/prompts');
const { guard } = require('../lib/guard');
const { body, text, reflections: readReflections, InputError, logError } = require('../lib/input');

const API_KEY = process.env.ANTHROPIC_API_KEY || process.env.Anthropic_API_Key || process.env.anthropic_api_key;
const client = new Anthropic({ apiKey: API_KEY });

const VALID_TYPES = ['performance_review', 'promo_case', 'interview_prep', 'sponsor_conversation', 'career_acceleration'];

const DEFAULT_FRAME = {
  performance_review: 'Redemption Sequence',
  promo_case: 'CAR · Competency-Mapped',
  interview_prep: 'STAR · JD-Mapped',
  sponsor_conversation: 'Briefing Memo',
  career_acceleration: 'Strategic Decision Memo',
};

// Model selection per artifact — All Sonnet 4.6 for tonight's submission to keep every
// generate call comfortably under Vercel's 60s hobby-tier cap. Opus 4.7 was tipping over
// on prose-heavy artifacts with full profile context. Sonnet quality is very strong for
// these structured artifacts; the prompt engineering (frame selection, evidence routing,
// source tagging) does most of the differentiation work.
const MODEL_BY_TYPE = {
  performance_review: 'claude-sonnet-4-6',
  promo_case: 'claude-sonnet-4-6',
  interview_prep: 'claude-sonnet-4-6',
  sponsor_conversation: 'claude-sonnet-4-6',
  career_acceleration: 'claude-sonnet-4-6',
};

module.exports = async (req, res) => {
  if (guard(req, res, { route: 'generate', limit: 20 })) return;

  if (!API_KEY) {
    console.error('generate: ANTHROPIC_API_KEY is not set');
    return res.status(500).json({ error: 'The server is not configured yet.' });
  }

  try {
    const input = body(req);
    const { dump, type } = input;

    if (!dump || typeof dump !== 'string' || dump.length < 30) {
      return res.status(400).json({ error: 'dump is required and must be at least 30 characters' });
    }
    if (!VALID_TYPES.includes(type)) {
      return res.status(400).json({ error: `type must be one of: ${VALID_TYPES.join(', ')}` });
    }

    // Every field is type-checked and capped (lib/input.js) to keep input tokens bounded.
    const trimmedDump = text(input, 'dump');
    const reflections = readReflections(input);
    const extra = {
      jd: text(input, 'jd'),
      feedback: text(input, 'feedback'),
      target_level: text(input, 'target_level'),
      sponsor: text(input, 'sponsor'),
      ask: text(input, 'ask'),
      targets: text(input, 'targets'),
    };

    const builder = ARTIFACT_PROMPTS[type];
    const userPrompt = builder(trimmedDump, reflections, extra);

    const model = MODEL_BY_TYPE[type] || 'claude-sonnet-4-6';
    const response = await client.messages.create({
      model,
      max_tokens: 4500,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const output = response.content[0]?.text || '';
    // Strip leading code fence if model added one
    const cleaned = output.replace(/^```(?:markdown|md)?\s*\n?/, '').replace(/\n?```\s*$/, '');

    return res.status(200).json({
      artifact: cleaned.trim(),
      frame: DEFAULT_FRAME[type],
      type,
      meta: {
        model: response.model,
        usage: response.usage,
      },
    });
  } catch (err) {
    if (err instanceof InputError) return res.status(err.status).json({ error: err.message });
    logError('generate', err);
    return res.status(500).json({ error: 'Generation failed. Try again.' });
  }
};
