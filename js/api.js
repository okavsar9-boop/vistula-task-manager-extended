// Thin client for the Supabase REST API (PostgREST). No libraries: every call is
// a plain fetch() so each request can be read, explained and modified by hand.

let config = null;
let onRequest = () => {};

/** Lets the UI display the last request (method + URL) for demonstration. */
export function setRequestListener(fn) {
  onRequest = fn;
}

export async function loadConfig() {
  const res = await fetch('config.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('config.json could not be loaded');
  config = await res.json();
  return config;
}

export function isConfigured() {
  return Boolean(
    config?.supabaseUrl &&
      config?.supabaseAnonKey &&
      !config.supabaseUrl.includes('YOUR-PROJECT') &&
      !config.supabaseAnonKey.includes('YOUR-PUBLIC')
  );
}

async function request(method, path, body) {
  const url = `${config.supabaseUrl.replace(/\/$/, '')}/rest/v1${path}`;
  const headers = {
    apikey: config.supabaseAnonKey,
    'Content-Type': 'application/json',
  };
  // Legacy anon keys are JWTs and go in Authorization too. The newer
  // "sb_publishable_..." keys are not JWTs, so they travel in apikey only.
  if (config.supabaseAnonKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${config.supabaseAnonKey}`;
  }
  // Ask PostgREST to return the changed rows so the UI never has to guess
  // (for DELETE this lets us notice when a security policy deleted nothing).
  if (method !== 'GET') headers.Prefer = 'return=representation';

  onRequest({ method, path: `/rest/v1${path}`, status: 'pending' });
  let res;
  try {
    res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    onRequest({ method, path: `/rest/v1${path}`, status: 'network error' });
    throw new Error('Cannot reach Supabase. Check your connection and config.json.');
  }
  onRequest({ method, path: `/rest/v1${path}`, status: res.status });

  if (!res.ok) {
    let detail = {};
    try {
      detail = await res.json();
    } catch {
      /* body is not JSON */
    }
    const err = new Error(detail.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = detail.code;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

// ---- Categories ------------------------------------------------------------
// GET  /categories?select=*
export const getCategories = () => request('GET', '/categories?select=*&order=name.asc');
// POST /categories
export const createCategory = (name) => request('POST', '/categories', { name });
// PATCH /categories?id=eq.N  (returns the updated rows)
export const updateCategory = (id, name) => request('PATCH', `/categories?id=eq.${Number(id)}`, { name });
// DELETE /categories?id=eq.N  (returns the deleted rows; fails with 409 while tasks still use it)
export const deleteCategory = (id) => request('DELETE', `/categories?id=eq.${Number(id)}`);

// ---- Tasks -----------------------------------------------------------------
/**
 * GET /tasks?select=*,categories(name)[&category_id=eq.N][&completed=eq.true|false]
 * "categories(name)" is a resource embed: PostgREST follows the foreign key
 * tasks.category_id -> categories.id and returns the category name with each task.
 * Filtering happens in the database, not in JavaScript.
 */
export function getTasks({ categoryId = 'all', status = 'all' } = {}) {
  let path = '/tasks?select=*,categories(name)';
  if (categoryId !== 'all') path += `&category_id=eq.${Number(categoryId)}`;
  if (status === 'active') path += '&completed=eq.false';
  if (status === 'completed') path += '&completed=eq.true';
  // Incomplete tasks first (false sorts before true), newest first inside each group.
  return request('GET', `${path}&order=completed.asc,id.desc`);
}

// POST /tasks
export const createTask = (task) => request('POST', '/tasks', task);
// PATCH /tasks?id=eq.N  (title, description, completed and/or category_id)
export const updateTask = (id, changes) => request('PATCH', `/tasks?id=eq.${Number(id)}`, changes);
// DELETE /tasks?id=eq.N
export const deleteTask = (id) => request('DELETE', `/tasks?id=eq.${Number(id)}`);
