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
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const token = authHeader.replace('Bearer ', '')
    const {
      data: { user: caller },
      error: authError,
    } = await adminClient.auth.getUser(token)

    if (authError || !caller) {
      return new Response(JSON.stringify({ error: 'Invalid or expired token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { email, full_name, organization_id, branch_id, role } = await req.json()
    if (!email || !role) {
      return new Response(JSON.stringify({ error: 'email and role are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Verify caller's GymFlow authorization from gym_user_access (never APR profiles)
    const { data: callerAccess, error: accessErr } = await adminClient
      .from('gym_user_access')
      .select('*')
      .eq('user_id', caller.id)
      .eq('status', 'active')

    if (accessErr || !callerAccess || callerAccess.length === 0) {
      return new Response(JSON.stringify({ error: 'Unauthorized: no active GymFlow access' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const isSuperAdmin = callerAccess.some((a) => a.role === 'platform_super_admin')
    const isOrgOwner =
      organization_id &&
      callerAccess.some((a) => a.role === 'organization_owner' && a.organization_id === organization_id)

    if (!isSuperAdmin && !isOrgOwner) {
      return new Response(JSON.stringify({ error: 'Forbidden: insufficient GymFlow privileges' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (!isSuperAdmin && role === 'platform_super_admin') {
      return new Response(JSON.stringify({ error: 'Only Platform Super Admin can assign platform_super_admin' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Find existing Auth user by email without resetting password or touching APR profiles
    const normalizedEmail = String(email).trim().toLowerCase()
    const { data: listData } = await adminClient.auth.admin.listUsers()
    const existingUser = listData?.users?.find((u) => (u.email || '').toLowerCase() === normalizedEmail)

    let targetUserId = existingUser?.id
    if (!targetUserId) {
      const { data: invited, error: inviteErr } = await adminClient.auth.admin.inviteUserByEmail(
        normalizedEmail,
        { data: { full_name: full_name || normalizedEmail } }
      )
      if (inviteErr || !invited?.user) {
        return new Response(JSON.stringify({ error: inviteErr?.message || 'Failed to invite user' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      targetUserId = invited.user.id
    }

    // Upsert gym_user_access
    const { data: accessRow, error: upsertErr } = await adminClient
      .from('gym_user_access')
      .upsert(
        {
          user_id: targetUserId,
          organization_id: organization_id || null,
          branch_id: branch_id || null,
          role,
          full_name: full_name || normalizedEmail,
          email: normalizedEmail,
          status: 'active',
        },
        { onConflict: 'user_id,organization_id,branch_id' }
      )
      .select()
      .single()

    if (upsertErr) {
      return new Response(JSON.stringify({ error: upsertErr.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    return new Response(
      JSON.stringify({
        user_id: targetUserId,
        invited: !existingUser,
        access: accessRow,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
