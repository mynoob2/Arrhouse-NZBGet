import { connection } from './connections.js';
import { join, request, ServiceError } from './http.js';
import { recent } from './recent.js';

type Login = { url: string; key: string };
const invalid = () => new ServiceError('Unexpected NZBGet response. Check the address and NZBGet version.');

async function rpc({ url, key }: Login, method: string, params: unknown[] = []) {
	// Never forward RPC error text, response bodies or redirect locations.
	const headers = { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(key).toString('base64') };
	const body = JSON.stringify({ method, params, id: 1 });
	const response = await request(join(url, '/jsonrpc'), headers, 5000, { method: 'POST', body }).catch((error) => {
		if (error.status === 401 || error.status === 403) throw new ServiceError('NZBGet refused access. Check the username, password and permissions.');
		throw new ServiceError(error.status ? `NZBGet returned HTTP ${error.status}. Check the direct address.` : 'Could not reach NZBGet in time. Check the address and network.');
	});
	const reply = await response.json().catch(() => null);
	if (reply?.error) throw new ServiceError('NZBGet rejected the request. Check permissions and API version.');
	if (!reply || typeof reply !== 'object' || !Object.hasOwn(reply, 'result')) throw invalid();
	return reply.result as unknown;
}

function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

function bytes(group: Record<string, unknown>, field: string) {
	const hi = group[field + 'Hi'], lo = group[field + 'Lo'], mb = group[field + 'MB'];
	if (typeof hi === 'number' && typeof lo === 'number') return hi * 2 ** 32 + (lo >>> 0);
	return typeof mb === 'number' && mb >= 0 ? mb * 1048576 : 0;
}

function group(raw: unknown) {
	if (!record(raw)) throw invalid();
	const { NZBID: id, NZBName: name, Status: status, Parameters } = raw;
	if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || typeof name !== 'string' || !name || typeof status !== 'string' || !status) throw invalid();
	// Sonarr and Radarr track their own parameter when present. Only NZBID goes to editqueue.
	const drone = Array.isArray(Parameters) && Parameters.find((p) => p?.Name === 'drone');
	const downloadId = typeof drone?.Value === 'string' && drone.Value ? drone.Value : String(id);
	const size = bytes(raw, 'FileSize'), left = bytes(raw, 'RemainingSize');
	const editable = ['QUEUED', 'PAUSED', 'DOWNLOADING'].includes(status);
	return { id, name, downloadId, status, size, left, editable };
}
export type Group = ReturnType<typeof group>;

async function queue(login: Login) {
	const [status, list] = await Promise.all([rpc(login, 'status'), rpc(login, 'listgroups', [0])]);
	if (!record(status) || typeof status.DownloadPaused !== 'boolean' || typeof status.DownloadRate !== 'number' || status.DownloadRate < 0 || !Array.isArray(list)) throw invalid();
	const groups = list.map(group);
	if (new Set(groups.map((g) => g.id)).size !== groups.length) throw invalid();
	return { paused: status.DownloadPaused, speed: status.DownloadRate, groups };
}

export async function tryNzbget(url: string, key: string) {
	await queue({ url, key });
	return 'Connected.';
}

export const nzbQueue = recent(async () => {
	const login = connection('nzbget');
	return login ? queue(login) : null;
}, (q) => q && !q.paused && q.groups.some((g) => g.status !== 'PAUSED') ? 10 : 30);

async function change(method: string, params: unknown[] = []) {
	const login = connection('nzbget');
	if (!login) throw new ServiceError('NZBGet is not connected.');
	const confirmed = await rpc(login, method, params).finally(() => nzbQueue.forget());
	if (confirmed !== true) throw new ServiceError('NZBGet did not confirm the change. Refresh the queue and check its status.');
}

export const pauseNzbget = (paused: boolean) => change(paused ? 'pausedownload' : 'resumedownload');
const commands = { pause: 'GroupPause', resume: 'GroupResume', up: 'GroupMoveOffset', remove: 'GroupDelete' };
export const editGroup = (id: number, action: keyof typeof commands) =>
	change('editqueue', [commands[action], action === 'up' ? '-1' : '', [id]]);
