import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.0'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok')
  const secret = request.headers.get('x-cron-secret')
  const expected = Deno.env.get('CRON_SECRET')
  if (!expected || secret !== expected) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  const url = Deno.env.get('SUPABASE_URL')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !service) return Response.json({ configured: false }, { status: 503 })
  const admin = createClient(url, service)
  const { error } = await admin.rpc('generate_notifications')
  if (error) return Response.json({ error: error.message }, { status: 500 })
  if (!Deno.env.get('RESEND_API_KEY')) {
    return Response.json({ ok: true, email: 'not_configured' })
  }
  return Response.json({ ok: true, email: 'provider_configured_delivery_is_manual' })
})
