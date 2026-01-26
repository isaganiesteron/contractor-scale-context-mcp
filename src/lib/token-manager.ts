/**
 * ============================================================================
 * TOKEN MANAGER - Handles OAuth token retrieval and caching
 * ============================================================================
 *
 * Responsibilities:
 * - Fetch OAuth access tokens from Supabase locations table
 * - Implement in-memory caching with TTL (default 5 minutes)
 * - Validate tokens exist and are non-empty
 * - Handle token fetch errors gracefully
 *
 * Note: This MCP server is read-only for tokens.
 * Token refresh is handled by the existing api-server infrastructure.
 */

import { getSupabaseClient } from './supabase';
import type { HighLevelEnv, CachedToken, LocationData } from './types';

// In-memory token cache
const tokenCache = new Map<string, CachedToken>();

// Default cache TTL: 5 minutes
const DEFAULT_TOKEN_CACHE_TTL = 5 * 60 * 1000;

/**
 * Gets the token cache TTL from environment or uses default
 */
function getTokenCacheTTL(env: HighLevelEnv): number {
	if (env.TOKEN_CACHE_TTL) {
		const ttl = parseInt(env.TOKEN_CACHE_TTL, 10);
		if (!isNaN(ttl) && ttl > 0) {
			return ttl;
		}
	}
	return DEFAULT_TOKEN_CACHE_TTL;
}

/**
 * Retrieves an access token for a given location ID
 * Uses caching to minimize Supabase queries
 *
 * @param locationId - The HighLevel location ID
 * @param env - Environment variables
 * @returns Token data including access token and metadata
 * @throws Error if token not found or invalid
 */
export async function getAccessToken(
	locationId: string,
	env: HighLevelEnv
): Promise<{
	accessToken: string;
	companyId: string | null;
	locationName: string | null;
}> {
	const now = Date.now();
	const cacheTTL = getTokenCacheTTL(env);

	// Check cache first
	const cached = tokenCache.get(locationId);
	if (cached && cached.expiresAt > now) {
		console.log(`Token cache hit for location: ${locationId}`);
		return {
			accessToken: cached.accessToken,
			companyId: cached.companyId,
			locationName: cached.locationName,
		};
	}

	console.log(`Token cache miss for location: ${locationId}, fetching from Supabase`);

	// Fetch from Supabase
	const supabase = getSupabaseClient(env);

	const { data, error } = await supabase
		.from('locations')
		.select('location_id, access_token, company_id, location_name')
		.eq('location_id', locationId)
		.single();

	if (error) {
		console.error(`Supabase error fetching token for ${locationId}:`, error.message);

		if (error.code === 'PGRST116') {
			// No rows found
			throw new Error(
				`Location "${locationId}" not found in the database.\n\n` +
					'This could mean:\n' +
					'  1. The location ID is incorrect\n' +
					'  2. The HighLevel account has not been connected yet\n' +
					'  3. The OAuth integration needs to be set up\n\n' +
					'Please verify the location ID or use a client name instead.'
			);
		}

		throw new Error(`Unable to retrieve access token for location "${locationId}". Database error: ${error.message}`);
	}

	const location = data as LocationData;

	// Validate token exists and is not empty
	if (!location.access_token || location.access_token.trim() === '') {
		const locationName = location.location_name ? ` (${location.location_name})` : '';
		throw new Error(
			`The access token for location "${locationId}"${locationName} is empty or missing.\n\n` +
				'This usually means the OAuth token has expired or was revoked.\n' +
				'Please re-authenticate this client through the HighLevel OAuth flow.'
		);
	}

	// Cache the token
	const cachedEntry: CachedToken = {
		accessToken: location.access_token,
		companyId: location.company_id,
		locationName: location.location_name,
		expiresAt: now + cacheTTL,
	};

	tokenCache.set(locationId, cachedEntry);
	console.log(`Token cached for location: ${locationId}, expires in ${cacheTTL / 1000}s`);

	return {
		accessToken: location.access_token,
		companyId: location.company_id,
		locationName: location.location_name,
	};
}

/**
 * Clears the token cache for a specific location or all locations
 * Useful for testing or forcing a refresh
 *
 * @param locationId - Optional location ID to clear, clears all if not provided
 */
export function clearTokenCache(locationId?: string): void {
	if (locationId) {
		tokenCache.delete(locationId);
		console.log(`Token cache cleared for location: ${locationId}`);
	} else {
		tokenCache.clear();
		console.log('Token cache cleared completely');
	}
}

/**
 * Gets cache statistics for monitoring
 */
export function getTokenCacheStats(): {
	size: number;
	entries: Array<{ locationId: string; expiresIn: number }>;
} {
	const now = Date.now();
	const entries: Array<{ locationId: string; expiresIn: number }> = [];

	tokenCache.forEach((value, key) => {
		entries.push({
			locationId: key,
			expiresIn: Math.max(0, Math.round((value.expiresAt - now) / 1000)),
		});
	});

	return {
		size: tokenCache.size,
		entries,
	};
}
