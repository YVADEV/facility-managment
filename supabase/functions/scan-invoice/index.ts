const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey',
}

const allowedCategories = new Set([
  'gas', 'electricity', 'water', 'internet', 'maintenance_fee', 'waste', 'repairs', 'insurance', 'taxes', 'rent', 'financing', 'capex', 'other',
])

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const key = Deno.env.get('OPENAI_API_KEY')
  if (!key) {
    return Response.json({ configured: false }, { status: 503, headers: cors })
  }
  const form = await request.formData()
  const file = form.get('file')
  if (!(file instanceof File)) {
    return Response.json({ error: 'Missing file' }, { status: 400, headers: cors })
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const binary = Array.from(bytes, (value) => String.fromCharCode(value)).join('')
  const encoded = btoa(binary)
  const mime = file.type || 'application/octet-stream'
  const prompt = 'Extract invoice fields. Return JSON only. Use null for every field you cannot read on the document. Never guess or invent a value. Keys: provider, invoiceNumber, invoiceDate, dueDate, totalMinor, currency, vatMinor, categoryKey, customerNumber, serviceAddress. Dates are YYYY-MM-DD. totalMinor and vatMinor are integers in minor units. currency is RON or EUR or null. categoryKey is one of gas, electricity, water, internet, maintenance_fee, waste, repairs, insurance, taxes, other, or null.'
  const content = mime === 'application/pdf'
    ? [
        { type: 'input_file', filename: file.name || 'invoice.pdf', file_data: `data:application/pdf;base64,${encoded}` },
        { type: 'input_text', text: prompt },
      ]
    : [
        { type: 'input_text', text: prompt },
        { type: 'input_image', image_url: `data:${mime};base64,${encoded}` },
      ]
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-4.1-mini', input: [{ role: 'user', content }] }),
  })
  if (!response.ok) {
    return Response.json({ error: 'The invoice service did not return a reading.' }, { status: 502, headers: cors })
  }
  const payload = await response.json()
  const text = extractText(payload)
  const parsed = parseObject(text)
  return Response.json({ configured: true, fields: sanitize(parsed), warnings: [] }, { headers: cors })
})

function extractText(payload: { output_text?: string; output?: Array<{ content?: Array<{ text?: string }> }> }): string {
  if (typeof payload.output_text === 'string') return payload.output_text
  const parts = payload.output?.flatMap((item) => item.content ?? []) ?? []
  return parts.map((part) => part.text ?? '').join('\n')
}

function parseObject(text: string): Record<string, unknown> {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) return {}
  try {
    const value = JSON.parse(text.slice(start, end + 1)) as unknown
    return value && typeof value === 'object' ? value as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function dateOrNull(value: unknown): string | null {
  const text = textOrNull(value)
  return text && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
}

function minorOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.round(value)
}

function sanitize(raw: Record<string, unknown>) {
  const currency = raw.currency === 'RON' || raw.currency === 'EUR' ? raw.currency : null
  const category = typeof raw.categoryKey === 'string' && allowedCategories.has(raw.categoryKey) ? raw.categoryKey : null
  return {
    provider: textOrNull(raw.provider),
    invoiceNumber: textOrNull(raw.invoiceNumber),
    invoiceDate: dateOrNull(raw.invoiceDate),
    dueDate: dateOrNull(raw.dueDate),
    totalMinor: minorOrNull(raw.totalMinor),
    currency,
    vatMinor: minorOrNull(raw.vatMinor),
    categoryKey: category,
    customerNumber: textOrNull(raw.customerNumber),
    serviceAddress: textOrNull(raw.serviceAddress),
    propertyId: null,
  }
}
