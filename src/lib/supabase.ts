import { createClient } from '@supabase/supabase-js';
import { observingFetch } from './serviceStatus';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Please check your .env file.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  global: {
    // Observed, not altered: a 402 or repeated gateway failure switches the
    // site into limited mode (serviceStatus.ts).
    fetch: observingFetch(),
    headers: {
      'x-application-name': 'advertising-platform',
    },
  },
  db: {
    schema: 'public',
  },
});
