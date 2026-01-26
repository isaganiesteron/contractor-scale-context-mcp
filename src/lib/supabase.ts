/**
 * ============================================================================
 * SUPABASE CLIENT - Factory for creating Supabase client instances
 * ============================================================================
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { HighLevelEnv } from './types';

// Cache the client instance per URL to avoid recreation
let cachedClient: SupabaseClient | null = null;
let cachedUrl: string | null = null;

/**
 * Creates or returns a cached Supabase client instance
 * Uses service key for server-side access to all tables
 */
export function getSupabaseClient(env: HighLevelEnv): SupabaseClient {
	if (!env.SUPABASE_URL) {
		throw new Error('SUPABASE_URL environment variable is not configured');
	}

	if (!env.SUPABASE_SERVICE_KEY) {
		throw new Error('SUPABASE_SERVICE_KEY environment variable is not configured');
	}

	// Return cached client if URL matches
	if (cachedClient && cachedUrl === env.SUPABASE_URL) {
		return cachedClient;
	}

	// Create new client
	cachedClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, {
		auth: {
			autoRefreshToken: false,
			persistSession: false,
		},
	});

	cachedUrl = env.SUPABASE_URL;

	return cachedClient;
}
