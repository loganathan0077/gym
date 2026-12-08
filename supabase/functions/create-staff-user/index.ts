// Supabase Edge Function: create-staff-user
// Deploy with: supabase functions deploy create-staff-user
// Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment secrets.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    const { data: { user: caller }, error: callerErr } = await userClient.auth.getUser()
    if (callerErr || !caller) {
      return new Response(JSON.stringify({ error: 'Unauthorized caller' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey)
    const body = await req.json()
    const { organization_id, full_name, email, password, mobile, role_id, branch_ids, default_branch_id } = body

    // Verify caller has org owner/admin + user_accounts.manage permission
    const { data: canManage } = await userClient.rpc('is_org_owner_or_admin', { p_org_id: organization_id })
    const { data: hasPerm } = await userClient.rpc('has_permission', { p_module: 'user_accounts', p_action: 'manage' })

    if (!canManage || !hasPerm) {
      return new Response(JSON.stringify({ error: 'Permission denied' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Create Supabase Auth user cleanly without disturbing caller session
    const { data: createdAuth, error: createAuthErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name },
    })

    if (createAuthErr || !createdAuth.user) {
      return new Response(JSON.stringify({ error: createAuthErr?.message || 'Failed to create auth user' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const newUserId = createdAuth.user.id
    const primaryBranch = default_branch_id || (Array.isArray(branch_ids) && branch_ids[0]) || null

    const { error: profErr } = await adminClient.from('profiles').insert({
      id: newUserId,
      organization_id,
      role_id,
      default_branch_id: primaryBranch,
      full_name,
      email,
      mobile: mobile || null,
      status: 'active',
    })

    if (profErr) {
      await adminClient.auth.admin.deleteUser(newUserId)
      return new Response(JSON.stringify({ error: profErr.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: roleRow } = await adminClient.from('roles').select('slug').eq('id', role_id).single()
    await adminClient.from('organization_members').insert({
      organization_id,
      user_id: newUserId,
      role_id,
      is_owner: roleRow?.slug === 'organization_owner',
      status: 'active',
    })

    if (Array.isArray(branch_ids) && branch_ids.length > 0) {
      await adminClient.from('user_branch_assignments').insert(
        branch_ids.map((bid: string) => ({
          organization_id,
          user_id: newUserId,
          branch_id: bid,
          is_default: bid === primaryBranch,
        }))
      )
      await adminClient.from('user_branch_access').insert(
        branch_ids.map((bid: string) => ({ user_id: newUserId, branch_id: bid }))
      )
    }

    await adminClient.from('audit_logs').insert({
      organization_id,
      user_id: caller.id,
      action: 'STAFF_ACCOUNT_CREATE',
      module: 'user_accounts',
      record_id: newUserId,
      new_values: { email, full_name, role_slug: roleRow?.slug, branch_ids },
    })

    return new Response(JSON.stringify({ user_id: newUserId, email }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
