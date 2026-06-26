/**
 * SUPABASE CLIENT - Factory for creating Supabase client instances
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { WorkerEnv } from './types';

let cachedClient: SupabaseClient | null = null;
let cachedUrl: string | null = null;

/**
 * Creates or returns a cached Supabase client instance
 */
export function getSupabaseClient(env: WorkerEnv): SupabaseClient {
	if (!env.SUPABASE_URL) {
		throw new Error('SUPABASE_URL environment variable is not configured');
	}

	if (!env.SUPABASE_SERVICE_KEY) {
		throw new Error('SUPABASE_SERVICE_KEY environment variable is not configured');
	}

	if (cachedClient && cachedUrl === env.SUPABASE_URL) {
		return cachedClient;
	}

	cachedClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, {
		auth: {
			autoRefreshToken: false,
			persistSession: false,
		},
	});

	cachedUrl = env.SUPABASE_URL;

	return cachedClient;
}
