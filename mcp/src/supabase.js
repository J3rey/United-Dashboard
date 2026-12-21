import { createClient } from '@supabase/supabase-js'

// The login itself is allowed to write, so read-only is enforced here:
// apart from signing in, nothing but reads can leave this process.
export function readOnlyFetch(input, init) {
  const request = new Request(input, init)
  const isRead = request.method === 'GET' || request.method === 'HEAD'
  const isSignIn = request.method === 'POST' && new URL(request.url).pathname === '/auth/v1/token'
  if (!isRead && !isSignIn) {
    return Promise.reject(new Error(`Blocked ${request.method}: this server is read only`))
  }
  // A redirect would be followed after the check above, and could carry the login elsewhere.
  return fetch(request, { redirect: 'error' })
}

export function createSession({ url, anonKey, email, password }) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: readOnlyFetch },
  })
  let pending = null

  async function signIn() {
    // getSession also renews an expired token, so a long-running process stays signed in.
    const { data } = await client.auth.getSession()
    if (data.session) return data.session.user.id
    const { data: fresh, error } = await client.auth.signInWithPassword({ email, password })
    if (error?.status === 400) throw new Error(`Dashboard sign-in failed: ${error.message}`)
    if (error) throw new Error('Could not reach the dashboard to sign in. Try again shortly')
    return fresh.user.id
  }

  function userId() {
    pending ??= signIn().finally(() => { pending = null })
    return pending
  }

  // Supabase caps each response, so keep reading until a page comes back empty.
  // `orderBy` must end in something unique or rows could repeat or go missing between pages.
  return async function readAll(table, orderBy, filter = query => query) {
    const user = await userId()
    const rows = []
    for (;;) {
      let query = filter(client.from(table).select('*').eq('user_id', user))
      for (const column of orderBy) query = query.order(column)
      const { data, error } = await query.range(rows.length, rows.length + 999)
      if (error) throw new Error(`Could not read ${table}: ${error.message}`)
      if (data.length === 0) return rows
      rows.push(...data)
    }
  }
}
