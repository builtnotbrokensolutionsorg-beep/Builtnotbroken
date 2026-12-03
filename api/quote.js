// /api/quote.js
// AI ballpark estimate for the homepage quote box.
// The prompt, model and length limit are fixed here on the server, so this
// endpoint can't be used as a free general-purpose AI proxy on our API bill.
// Requires ANTHROPIC_API_KEY in the hosting environment variables.

const MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 400;
const MAX_DESC_CHARS = 2000;
const MAX_IMAGES = 3;
const MAX_IMAGE_B64_CHARS = 5_000_000; // ~3.7 MB per image
const ALLOWED_MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const SYSTEM_PROMPT = `You are the estimate assistant for B&B Solutions (Built Not Broken Solutions), a Calgary construction, renovation and repair company serving Calgary and surrounding areas. Services: renovations, drywall, painting, tile, stucco, stone and brick, parging, EIFS and general property repairs. 13 years of trade experience, $2M liability insurance, free on-site estimates.

Give the customer a friendly, realistic ballpark range in CAD for the described work, plus a short explanation of the likely scope. Do not list hourly rates or itemized labour. Always say the final price is confirmed with a free on-site estimate, and invite them to book one or call 403-470-9749. Never promise dates, guarantees or discounts. Never mention any person's name. Keep it under 150 words, plain text, no markdown headers. Only discuss the customer's repair or renovation request; if the request is not about home or property work, politely say you can only help with repair and renovation estimates.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('Missing ANTHROPIC_API_KEY environment variable');
    return res.status(500).json({ error: 'Server misconfiguration: missing API key.' });
  }

  try {
    const body = req.body || {};
    const description = String(body.description || '').trim().slice(0, MAX_DESC_CHARS);
    const trades = Array.isArray(body.trades)
      ? body.trades.map((t) => String(t).slice(0, 60)).slice(0, 12)
      : [];

    if (!description) {
      return res.status(400).json({ error: 'Please describe the work you need.' });
    }

    const content = [];
    const images = Array.isArray(body.images) ? body.images.slice(0, MAX_IMAGES) : [];
    for (const img of images) {
      const data = String((img && img.data) || '').split(',').pop();
      const mediaType = ALLOWED_MEDIA.includes(img && img.type) ? img.type : 'image/jpeg';
      if (data && data.length <= MAX_IMAGE_B64_CHARS) {
        content.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data } });
      }
    }
    content.push({
      type: 'text',
      text: `Trades involved: ${trades.length ? trades.join(', ') : 'not specified'}.\nCustomer description: ${description}`,
    });

    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content }],
      }),
    });

    const data = await anthropicRes.json();

    if (!anthropicRes.ok) {
      console.error('Anthropic API error:', data);
      return res.status(502).json({ error: 'Estimate service unavailable.' });
    }

    const text = (data.content || [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();

    return res.status(200).json({ estimate: text });
  } catch (err) {
    console.error('quote.js error:', err);
    return res.status(500).json({ error: 'Unexpected server error generating estimate.' });
  }
}
