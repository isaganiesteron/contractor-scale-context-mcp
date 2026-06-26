/**
 * CLIENT IDENTIFIER RESOLVER - Maps client names to location IDs via master_clients
 */

import { getSupabaseClient } from './supabase';
import type { WorkerEnv, MasterClientData } from './types';

/**
 * Resolves a client name to a location ID
 */
export async function resolveLocationId(clientName: string, env: WorkerEnv): Promise<string> {
	const trimmed = clientName.trim();
	if (!trimmed) {
		throw new Error('clientName is required');
	}

	console.log(`Looking up client in master_clients: ${trimmed}`);

	const supabase = getSupabaseClient(env);

	let { data, error } = await supabase.from('master_clients').select('location_id').eq('client_name', trimmed).single();

	if (error && error.code === 'PGRST116') {
		const { data: iData, error: iError } = await supabase
			.from('master_clients')
			.select('location_id')
			.ilike('client_name', trimmed)
			.single();

		data = iData;
		error = iError;
	}

	if (error) {
		console.error(`Error looking up client ${trimmed}:`, error.message);

		if (error.code === 'PGRST116') {
			const availableClients = await getAvailableClientNames(env);

			if (availableClients.length > 0) {
				let errorMsg = `Client "${trimmed}" not found.`;
				errorMsg += `\n\nAvailable clients (${availableClients.length}): ${availableClients.slice(0, 10).join(', ')}`;
				if (availableClients.length > 10) {
					errorMsg += `... and ${availableClients.length - 10} more. Use list_clients tool to see all.`;
				}
				throw new Error(errorMsg);
			}

			throw new Error(`Client "${trimmed}" not found. No clients are configured in the database yet.`);
		}

		throw new Error(`Unable to look up client "${trimmed}". Database error: ${error.message}`);
	}

	const client = data as MasterClientData;

	if (!client.location_id) {
		throw new Error(`Client '${trimmed}' has no associated location ID configured.`);
	}

	return client.location_id;
}

/**
 * Looks up a client name in master_clients and returns the canonical client_name
 */
export async function resolveClientName(clientName: string, env: WorkerEnv): Promise<string> {
	const trimmed = clientName.trim();
	if (!trimmed) {
		throw new Error('clientName is required');
	}

	const supabase = getSupabaseClient(env);

	let { data, error } = await supabase.from('master_clients').select('client_name').eq('client_name', trimmed).single();

	if (error && error.code === 'PGRST116') {
		const { data: iData, error: iError } = await supabase
			.from('master_clients')
			.select('client_name')
			.ilike('client_name', trimmed)
			.single();

		data = iData;
		error = iError;
	}

	if (error) {
		if (error.code === 'PGRST116') {
			const availableClients = await getAvailableClientNames(env);
			let errorMsg = `Client "${trimmed}" not found.`;

			if (availableClients.length > 0) {
				errorMsg += `\n\nAvailable clients (${availableClients.length}): ${availableClients.slice(0, 10).join(', ')}`;
				if (availableClients.length > 10) {
					errorMsg += `... and ${availableClients.length - 10} more. Use list_clients tool to see all.`;
				}
			}

			throw new Error(errorMsg);
		}

		throw new Error(`Unable to look up client "${trimmed}". Database error: ${error.message}`);
	}

	if (!data?.client_name) {
		throw new Error(`Client "${trimmed}" not found.`);
	}

	return data.client_name;
}

async function getAvailableClientNames(env: WorkerEnv): Promise<string[]> {
	try {
		const supabase = getSupabaseClient(env);
		const { data, error } = await supabase.from('master_clients').select('client_name').order('client_name');

		if (error) {
			console.error('Error fetching available clients:', error.message);
			return [];
		}

		return (data || []).map((row) => row.client_name).filter(Boolean);
	} catch (err) {
		console.error('Exception fetching available clients:', err);
		return [];
	}
}
