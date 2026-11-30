import { supabase } from './supabase';

/**
 * The Authorization header for a `generate-image` call: the signed-in person's
 * access token, or null when nobody is signed in.
 *
 * The function used to accept the public anon key, which let anyone who read
 * the bundle spend the provider account. It now resolves the user itself and
 * answers 401 otherwise, so a signed-out caller should not spend the request.
 */
export async function generationAuthHeader(): Promise<string | null> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    const token = data.session?.access_token;
    return token ? `Bearer ${token}` : null;
  } catch {
    return null;
  }
}
