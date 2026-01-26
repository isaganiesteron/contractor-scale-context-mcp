/**
 * ============================================================================
 * CLIENT IDENTIFIER RESOLVER - Maps client names to location IDs
 * ============================================================================
 *
 * Responsibilities:
 * - Accept either clientName or locationId as input
 * - Resolve clientName to locationId via master_clients table lookup
 * - Cache mappings to minimize database queries (10 minute TTL)
 * - Provide helpful error messages for invalid clients
 */

import { getSupabaseClient } from './supabase';
import type { HighLevelEnv, CachedClient, MasterClientData } from './types';

// In-memory client mapping cache
const clientCache = new Map<string, CachedClient>();

// Default cache TTL: 10 minutes
const DEFAULT_CLIENT_CACHE_TTL = 10 * 60 * 1000;

/**
 * Gets the client cache TTL from environment or uses default
 */
function getClientCacheTTL(env: HighLevelEnv): number {
	if (env.CLIENT_CACHE_TTL) {
		const ttl = parseInt(env.CLIENT_CACHE_TTL, 10);
		if (!isNaN(ttl) && ttl > 0) {
			return ttl;
		}
	}
	return DEFAULT_CLIENT_CACHE_TTL;
}

/**
 * Resolves a client identifier to a location ID
 *
 * @param params - Object containing either clientName or locationId
 * @param env - Environment variables
 * @returns The resolved location ID
 * @throws Error if neither identifier provided or client not found
 */
export async function resolveLocationId(
	params: { clientName?: string; locationId?: string },
	env: HighLevelEnv
): Promise<string> {
	const { clientName, locationId } = params;

	// If locationId is provided, use it directly
	if (locationId && locationId.trim() !== '') {
		console.log(`Using provided locationId: ${locationId}`);
		return locationId.trim();
	}

	// If clientName is provided, look it up
	if (clientName && clientName.trim() !== '') {
		return resolveClientNameToLocationId(clientName.trim(), env);
	}

	// Neither provided - error with helpful guidance
	throw new Error(
		'Please specify which client account to use. Provide either:\n' +
			'  - clientName: The business name (e.g., "ABC Remodeling")\n' +
			'  - locationId: The HighLevel location ID (e.g., "LN27DIXpeAMiwdjXhDZw")\n\n' +
			'Use the list_clients tool to see all available client names.'
	);
}

/**
 * Looks up a location ID from a client name
 *
 * @param clientName - The client name to look up
 * @param env - Environment variables
 * @returns The location ID for the client
 * @throws Error if client not found
 */
async function resolveClientNameToLocationId(clientName: string, env: HighLevelEnv): Promise<string> {
	const now = Date.now();
	const cacheTTL = getClientCacheTTL(env);

	// Normalize client name for cache key (case-insensitive lookup)
	const cacheKey = clientName.toLowerCase();

	// Check cache first
	const cached = clientCache.get(cacheKey);
	if (cached && cached.expiresAt > now) {
		console.log(`Client cache hit for: ${clientName} -> ${cached.locationId}`);
		return cached.locationId;
	}

	console.log(`Client cache miss for: ${clientName}, fetching from Supabase`);

	// Fetch from Supabase
	const supabase = getSupabaseClient(env);

	// Try exact match first
	let { data, error } = await supabase.from('master_clients').select('location_id').eq('client_name', clientName).single();

	// If exact match fails, try case-insensitive match
	if (error && error.code === 'PGRST116') {
		const { data: iData, error: iError } = await supabase.from('master_clients').select('location_id').ilike('client_name', clientName).single();

		data = iData;
		error = iError;
	}

	if (error) {
		console.error(`Error looking up client ${clientName}:`, error.message);

		if (error.code === 'PGRST116') {
			// No rows found - get list of available clients for helpful error
			const availableClients = await getAvailableClientNames(env);

			if (availableClients.length > 0) {
				const suggestions = findSimilarNames(clientName, availableClients);
				let errorMsg = `Client "${clientName}" not found.`;

				if (suggestions.length > 0) {
					errorMsg += `\n\nDid you mean: ${suggestions.join(', ')}?`;
				}

				errorMsg += `\n\nAvailable clients (${availableClients.length}): ${availableClients.slice(0, 10).join(', ')}`;
				if (availableClients.length > 10) {
					errorMsg += `... and ${availableClients.length - 10} more. Use list_clients tool to see all.`;
				}

				throw new Error(errorMsg);
			}

			throw new Error(`Client "${clientName}" not found. No clients are configured in the database yet.`);
		}

		throw new Error(`Unable to look up client "${clientName}". Database error: ${error.message}`);
	}

	const client = data as MasterClientData;

	if (!client.location_id) {
		throw new Error(`Client '${clientName}' has no associated location ID configured.`);
	}

	// Cache the mapping
	const cachedEntry: CachedClient = {
		locationId: client.location_id,
		expiresAt: now + cacheTTL,
	};

	clientCache.set(cacheKey, cachedEntry);
	console.log(`Client mapping cached: ${clientName} -> ${client.location_id}, expires in ${cacheTTL / 1000}s`);

	return client.location_id;
}

/**
 * Finds similar client names for "did you mean" suggestions
 * Uses simple substring matching and Levenshtein-like similarity
 */
function findSimilarNames(input: string, availableNames: string[]): string[] {
	const inputLower = input.toLowerCase();
	const suggestions: Array<{ name: string; score: number }> = [];

	for (const name of availableNames) {
		const nameLower = name.toLowerCase();

		// Check for substring match
		if (nameLower.includes(inputLower) || inputLower.includes(nameLower)) {
			suggestions.push({ name, score: 3 });
			continue;
		}

		// Check for word overlap
		const inputWords = inputLower.split(/\s+/);
		const nameWords = nameLower.split(/\s+/);
		const commonWords = inputWords.filter((w) => nameWords.some((nw) => nw.includes(w) || w.includes(nw)));
		if (commonWords.length > 0) {
			suggestions.push({ name, score: 2 });
			continue;
		}

		// Check for similar starting characters
		if (nameLower.startsWith(inputLower.substring(0, 3)) || inputLower.startsWith(nameLower.substring(0, 3))) {
			suggestions.push({ name, score: 1 });
		}
	}

	// Sort by score (highest first) and return top 3
	return suggestions
		.sort((a, b) => b.score - a.score)
		.slice(0, 3)
		.map((s) => s.name);
}

/**
 * Gets a list of all available client names for error messages
 * Cached internally with same TTL as client mappings
 */
let availableClientsCache: { names: string[]; expiresAt: number } | null = null;

async function getAvailableClientNames(env: HighLevelEnv): Promise<string[]> {
	const now = Date.now();
	const cacheTTL = getClientCacheTTL(env);

	// Check cache
	if (availableClientsCache && availableClientsCache.expiresAt > now) {
		return availableClientsCache.names;
	}

	try {
		const supabase = getSupabaseClient(env);
		const { data, error } = await supabase.from('master_clients').select('client_name').order('client_name');

		if (error) {
			console.error('Error fetching available clients:', error.message);
			return [];
		}

		const names = (data || []).map((row) => row.client_name).filter(Boolean);

		// Cache the list
		availableClientsCache = {
			names,
			expiresAt: now + cacheTTL,
		};

		return names;
	} catch (err) {
		console.error('Exception fetching available clients:', err);
		return [];
	}
}

/**
 * Clears the client cache for a specific client or all clients
 *
 * @param clientName - Optional client name to clear, clears all if not provided
 */
export function clearClientCache(clientName?: string): void {
	if (clientName) {
		const cacheKey = clientName.toLowerCase();
		clientCache.delete(cacheKey);
		console.log(`Client cache cleared for: ${clientName}`);
	} else {
		clientCache.clear();
		availableClientsCache = null;
		console.log('Client cache cleared completely');
	}
}

/**
 * Gets cache statistics for monitoring
 */
export function getClientCacheStats(): {
	size: number;
	entries: Array<{ clientName: string; locationId: string; expiresIn: number }>;
} {
	const now = Date.now();
	const entries: Array<{ clientName: string; locationId: string; expiresIn: number }> = [];

	clientCache.forEach((value, key) => {
		entries.push({
			clientName: key,
			locationId: value.locationId,
			expiresIn: Math.max(0, Math.round((value.expiresAt - now) / 1000)),
		});
	});

	return {
		size: clientCache.size,
		entries,
	};
}
