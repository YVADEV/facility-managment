import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.0'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey',
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anon || !service) {
    return Response.json({ error: 'Server credentials are not configured.' }, { status: 503, headers: cors })
  }
  const authorization = request.headers.get('Authorization') ?? ''
  const caller = createClient(url, anon, { global: { headers: { Authorization: authorization } } })
  const { data: userData, error: userError } = await caller.auth.getUser()
  if (userError || !userData.user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: cors })
  const admin = createClient(url, service)
  const { data: member } = await admin.from('organization_members').select('organization_id, role').eq('user_id', userData.user.id).maybeSingle()
  if (!member || member.role !== 'owner') return Response.json({ error: 'Forbidden' }, { status: 403, headers: cors })
  const body = await request.json() as { email?: string; firstName?: string; lastName?: string; role?: string; propertyIds?: string[] | null }
  const role = body.role === 'manager' ? 'manager' : 'viewer'
  const temporaryPassword = `Estate-${crypto.randomUUID().slice(0, 8)}A1`
  const { error } = await admin.auth.admin.createUser({
    email: body.email ?? '',
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: {
      first_name: body.firstName ?? '',
      last_name: body.lastName ?? '',
      invite_organization_id: member.organization_id,
      invite_role: role,
      invite_property_ids: body.propertyIds ?? [],
    },
  })
  if (error) return Response.json({ error: error.message }, { status: 400, headers: cors })
  return Response.json({ email: body.email, temporaryPassword }, { headers: cors })
})
