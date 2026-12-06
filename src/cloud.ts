import { createClient } from '@supabase/supabase-js'
import { emptyState, mutate, restoreBackup } from '../shared/finance.mjs'
import type { Action, State, User } from './types'
import { isNative, nativeDownload, nativeRequest } from './native'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY
export const cloudEnabled = !!(url && key)
export const supabase = cloudEnabled ? createClient(url, key, { auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } }) : null
const table = 'finora_workspaces'
export const simpleUsername = 'joshuasetiawan'
const simpleEmail = 'joshuasetiawan@finora.example.com'
export const isRecoveringPassword = () => false
let activeCloud = false

function failure(error: { message: string; code?: string } | null) {
  if (!error) return
  if (['42P01', 'PGRST205'].includes(error.code || '')) throw new Error('The Finora table is missing in Supabase. Apply the Finora SQL migration first.')
  throw new Error(error.message)
}
async function identity() {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.getUser()
  if (error?.status === 401 || error?.code === 'session_not_found') {
    await supabase.auth.signOut({ scope: 'local' })
    throw Object.assign(new Error('Sesi berakhir. Silakan masuk kembali.'), { status: 401 })
  }
  failure(error)
  if (!data.user) throw Object.assign(new Error('Please sign in to continue.'), { status: 401 })
  if (data.user.email?.toLowerCase() !== simpleEmail) {
    await supabase.auth.signOut()
    throw Object.assign(new Error('Sign in with your Finora account.'), { status: 401 })
  }
  return data.user
}
async function workspace() {
  const auth = await identity()
  const { data: existing, error } = await supabase!.from(table).select('version,data').eq('user_id', auth.id).maybeSingle()
  failure(error)
  if (existing) return { state: existing.data as State, user: { id: auth.id, email: auth.email || '', demo: false } as User }
  const state = emptyState(auth.user_metadata?.name || auth.email?.split('@')[0] || 'You') as State
  state.profile.onboarded = true
  state.accounts = [{ id: 'primary-cash', name: 'Cash', type: 'cash', currency: 'TWD', initialBalance: 0, archived: false }]
  const { data: created, error: insertError } = await supabase!.from(table).insert({ user_id: auth.id, version: 0, data: state }).select('version,data').maybeSingle()
  if (insertError?.code === '23505') return workspace()
  failure(insertError)
  return { state: created!.data as State, user: { id: auth.id, email: auth.email || '', demo: false } as User }
}
async function change(payload: Action & { version: number }, backup?: unknown) {
  const current = await workspace()
  if (payload.version !== current.state.version) throw Object.assign(new Error('Your data changed in another tab. Reloaded the latest version; please try again.'), { status: 409 })
  const next = backup ? restoreBackup(backup, current.state.version) as State : mutate(current.state, payload) as State
  const { data, error } = await supabase!.from(table).update({ data: next, version: next.version, updated_at: new Date().toISOString() }).eq('user_id', current.user.id).eq('version', current.state.version).select('data').maybeSingle()
  failure(error)
  if (!data) throw Object.assign(new Error('Your data changed in another tab. Reloaded the latest version; please try again.'), { status: 409 })
  return { state: data.data as State, user: current.user }
}
export async function cloudRequest(path: string, payload: unknown, localRequest: (path: string, payload?: unknown) => Promise<any>): Promise<any> {
  const local = isNative ? nativeRequest : localRequest
  if (!supabase) return local(path, payload)
  if (path === '/api/auth/demo') throw new Error('Sign in with your Finora account.')
  if (path === '/api/state') {
    const { data, error } = await supabase.auth.getSession(); failure(error)
    if (!data.session) { activeCloud = false; throw Object.assign(new Error('Sign in to continue.'), { status: 401 }) }
    activeCloud = true; return workspace()
  }
  if (path === '/api/auth/login') {
    const p = payload as { username?: string; password: string }
    if (p.username?.trim().toLowerCase() !== simpleUsername) throw new Error('Nama pengguna atau kata sandi salah.')
    const { error } = await supabase.auth.signInWithPassword({ email: simpleEmail, password: p.password })
    if (error?.code === 'invalid_credentials') throw new Error('Nama pengguna atau kata sandi salah.')
    if (error?.name === 'AuthRetryableFetchError') throw new Error('Tidak bisa terhubung. Periksa koneksi internet dan coba lagi.')
    failure(error)
    activeCloud = true; return workspace()
  }
  if (path === '/api/auth/register' || path === '/api/auth/reset') throw new Error('This app uses one Finora account. Sign in instead.')
  if (path === '/api/auth/logout') {
    if (activeCloud) { const { error } = await supabase.auth.signOut(); failure(error); activeCloud = false }
    await local(path, {})
    return { ok: true }
  }
  if (!activeCloud) return local(path, payload)
  if (path === '/api/action') return change(payload as Action & { version: number })
  if (path === '/api/import') { const p = payload as { version: number; backup: unknown }; return change({ version: p.version, type: 'import', payload: {} }, p.backup) }
  if (path === '/api/delete-account') {
    const auth = await identity(), p = payload as { password: string }
    const { error: loginError } = await supabase.auth.signInWithPassword({ email: auth.email!, password: p.password }); failure(loginError)
    const { error } = await supabase.from(table).delete().eq('user_id', auth.id); failure(error)
    await supabase.auth.signOut(); activeCloud = false
    await local('/api/auth/logout', {})
    return { ok: true }
  }
  return local(path, payload)
}

export async function downloadFromServer(path: string, name: string) {
  if (isNative) {
    const current = activeCloud ? await workspace() : await nativeRequest('/api/state')
    if (!('state' in current)) throw new Error('Sign in to export your data.')
    return nativeDownload(path, name, current.state)
  }
  const headers: Record<string, string> = {}
  if (activeCloud && supabase) {
    const { data, error } = await supabase.auth.getSession(); failure(error)
    if (!data.session) throw new Error('Please sign in again to download your report.')
    headers.Authorization = `Bearer ${data.session.access_token}`
  }
  const response = await fetch(path, { headers })
  if (!response.ok) { const data = await response.json(); throw new Error(data.error || 'Download failed.') }
  const objectUrl = URL.createObjectURL(await response.blob())
  const link = document.createElement('a'); link.href = objectUrl; link.download = name; link.click()
  setTimeout(() => URL.revokeObjectURL(objectUrl), 30000)
}
