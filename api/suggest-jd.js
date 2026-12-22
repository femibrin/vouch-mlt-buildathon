// /api/suggest-jd — Generates a plausible JD based on the user's resume + direction
// POST { resume, direction? } → { jd, role_title }

const Anthropic = require('@anthropic-ai/sdk').default;
const { guard } = require('../lib/guard');
const { body, text, wrap, DATA_RULE, InputError, logError } = require('../lib/input');

const SYSTEM = `You generate a plausible, specific job description for a role a person could target as their next move, based on their resume.

The JD should be:
- Realistic — a role that exists at a company archetype matching their profile (FAANG / scale-up / enterprise / startup)
- Stretching — at or one level above where they're currently demonstrated, not just lateral
- Specific — use real-sounding role title, company archetype, and concrete responsibilities
- Honest about the gap — include 1-2 nice-to-haves the user may not yet have, so the AI's later interview-prep can address them

Return ONLY valid JSON with this shape:

{
  "role_title": "Specific role title — e.g., 'Senior Product Manager, Enterprise AI'",
  "company_archetype": "Company archetype — e.g., 'Series C enterprise AI startup, ~250 employees'",
  "jd": "Full job description as a multi-paragraph string. Include: About the role, About you (required), Bonus (nice-to-have). 300-500 words."
}

${DATA_RULE}`;

const API_KEY = process.env.ANTHROPIC_API_KEY || process.env.Anthropic_API_Key || process.env.anthropic_api_key;
const client = new Anthropic({ apiKey: API_KEY });

module.exports = async (req, res) => {
  if (guard(req, res, { route: 'suggest-jd', limit: 20 })) return;

  if (!API_KEY) {
    console.error('suggest-jd: ANTHROPIC_API_KEY is not set');
    return res.status(500).json({ error: 'The server is not configured yet.' });
  }

  try {
    const input = body(req);
    if (!input.resume || typeof input.resume !== 'string' || input.resume.length < 100) {
      return res.status(400).json({ error: 'resume is required (paste at least 100 chars of resume content)' });
    }
    const resume = text(input, 'resume');
    const direction = text(input, 'direction');

    const prompt = `USER PREFERENCE (optional direction):
${direction ? wrap('direction', direction) : '(no specific direction — pick the most plausible stretch role from the resume)'}

RESUME:
${wrap('resume', resume)}`;

    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2000,
      system: SYSTEM,
      messages: [{ role: 'user', content: prompt }],
    });

    const text0 = response.content[0]?.text || '';
    let jsonText = text0.trim();
    const fenceMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (fenceMatch) jsonText = fenceMatch[1].trim();
    const firstBrace = jsonText.indexOf('{');
    if (firstBrace > 0) jsonText = jsonText.slice(firstBrace);

    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (e) {
      console.error('suggest-jd: unparseable model output', { length: text0.length });
      return res.status(502).json({ error: 'Vouch could not read the suggestion. Try again.' });
    }

    // Return only the three expected fields, as strings.
    const str = (v) => (typeof v === 'string' ? v : '');
    return res.status(200).json({
      role_title: str(parsed && parsed.role_title),
      company_archetype: str(parsed && parsed.company_archetype),
      jd: str(parsed && parsed.jd),
    });
  } catch (err) {
    if (err instanceof InputError) return res.status(err.status).json({ error: err.message });
    logError('suggest-jd', err);
    return res.status(500).json({ error: 'JD suggestion failed. Try again.' });
  }
};
