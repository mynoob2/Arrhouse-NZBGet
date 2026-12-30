import { createServer } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { App, Visitor } from './app.ts';
import { control, KEYS, PEOPLE, resetWork, startStandIns, work } from './stand-ins.ts';

let app: App, admin: Visitor, friend: Visitor, url: string;
let services: Awaited<ReturnType<typeof startStandIns>>;
const credentials = { key: 'fixture-user', secret: 'test:password' };
const token = Buffer.from(credentials.key + ':' + credentials.secret).toString('base64');
const writes: unknown[] = [];
let mode = '', paused = false;
const server = createServer(async (req, res) => {
	if (req.method !== 'POST' || req.url !== '/base/jsonrpc') return void res.writeHead(404).end();
	if (req.headers.authorization !== 'Basic ' + token) return void res.writeHead(401).end(credentials.secret);
	let body = '';
	for await (const part of req) body += part;
	const { method, params, id } = JSON.parse(body);
	const result = (result: unknown) => res.end(JSON.stringify({ id, result }));
	if (mode === 'error') return void res.end(JSON.stringify({ error: { message: credentials.secret } }));
	if (mode === 'bad') return void res.end('<html>login</html>');
	if (method === 'status') return void result({ DownloadPaused: paused, DownloadRate: 1500000 });
	if (method === 'listgroups') return void result([
		{ NZBID: 42, NZBName: 'hidden-release', Status: 'DOWNLOADING', FileSizeHi: 2, FileSizeLo: 0, RemainingSizeHi: 1, RemainingSizeLo: 0,
			Parameters: [{ Name: 'drone', Value: 'fixture-track' }, { Name: 'private', Value: credentials.secret }] },
		{ NZBID: 43, NZBName: 'manual.nzb', Status: 'PAUSED', FileSizeMB: 1024, RemainingSizeMB: 512 },
		{ NZBID: 44, NZBName: 'finished.nzb', Status: 'UNPACKING' }
	]);
	writes.push([method, params]);
	if (method === 'pausedownload' || method === 'resumedownload') paused = method === 'pausedownload';
	result(mode !== 'false');
});
const save = () => admin.post('/manage?/save', { id: 'nzbget', url, ...credentials });
const act = (id: string, what: string, who = admin) => who.post('/activity?/' + (id === 'nzbget' ? 'all' : 'download'), { id, do: what });
const safe = (text: string) => {
	for (const secret of [credentials.key, credentials.secret, token]) expect(text).not.toContain(secret);
};

beforeAll(async () => {
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	url = 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/base';
	services = await startStandIns();
	app = await new App({ PLEX_TV_URL: services.tv, OWNER: 'alex@example.com' }).start({ LOCAL_LOGIN: 'true' });
	const local = new Visitor(app.url);
	await local.post('/auth/local', { code: app.code() });
	await local.post('/manage/sign-in?/save', { issuer: `${services.oidc}/application/o/home/`, clientId: 'home', secret: KEYS.oidc, adminGroups: 'arrhouse-admins' });
	admin = new Visitor(app.url);
	friend = new Visitor(app.url);
	control.person = PEOPLE.admin;
	await admin.go('/auth/login?with=authentik');
	control.person = PEOPLE.friend;
	await friend.go('/auth/login?with=authentik');
	for (const id of ['sonarr', 'sabnzbd'] as const) await admin.post('/manage?/save', { id, url: services[id], key: KEYS[id] });
}, 60000);

afterAll(async () => {
	server.close();
	await app.stop();
	services.close();
});

beforeEach(async () => {
	resetWork();
	work.rows.sonarr[3].downloadId = 'fixture-track';
	writes.length = 0;
	mode = '';
	paused = false;
	const saved = await save();
	expect(saved.html).toContain('Saved. Connected');
	safe(saved.html);
});

it('merges drone IDs, keeps SABnzbd separate and hides credentials and raw groups', async () => {
	const { html } = await admin.go('/activity');
	safe(html + app.log);
	expect(html).toContain('1.50 MB per second');
	expect(html).toContain('38 MB per second');
	expect(html).toContain('4.3 of 8.6 GB');
	expect(html).toContain('manual.nzb');
	expect(html).toContain('Unpacking (read only)');
	expect(html).not.toContain('hidden-release');
	expect(html.replace(/<!--.*?-->/g, '').match(/<h3[^>]*>Kitchen Rivals, season 2, episode 6/g)).toHaveLength(1);
	expect((await act('nzbget-42', 'remove')).status).toBe(200);
	expect(work.rows.sonarr.some((r) => r.id === 8)).toBe(false);
	expect(writes).toEqual([]);
});

it('sends group IDs and v18 editqueue arguments, and scopes global changes', async () => {
	await act('nzbget', 'pause');
	expect(paused).toBe(true);
	expect(work.paused).toBe(false);
	await act('nzbget', 'resume');
	await act('nzbget-42', 'pause');
	await act('nzbget-43', 'resume');
	await act('nzbget-43', 'up');
	await act('nzbget-43', 'remove');
	expect(writes).toEqual([
		['pausedownload', []], ['resumedownload', []],
		['editqueue', ['GroupPause', '', [42]]], ['editqueue', ['GroupResume', '', [43]]],
		['editqueue', ['GroupMoveOffset', '-1', [43]]], ['editqueue', ['GroupDelete', '', [43]]]
	]);
});

it('matches numeric Arr download IDs when the drone parameter is missing', async () => {
	work.rows.sonarr[3].downloadId = '43';
	await save();
	const { html } = await admin.go('/activity');
	expect(html).not.toContain('manual.nzb');
	expect(html).toContain('Kitchen Rivals, season 2, episode 6');
	expect((await act('nzbget-43', 'remove')).status).toBe(200);
	expect(work.rows.sonarr.some((r) => r.id === 8)).toBe(false);
	expect(writes).toEqual([]);
});

it('works without SABnzbd and forgets a removed connection', async () => {
	await admin.post('/manage?/remove', { id: 'sabnzbd' });
	try {
		const { html } = await admin.go('/activity');
		expect(html).not.toContain('38 MB per second');
		expect(html).toContain('manual.nzb');
		await admin.post('/manage?/remove', { id: 'nzbget' });
		expect((await admin.go('/activity')).html).not.toContain('manual.nzb');
		expect((await act('nzbget', 'pause')).status).toBe(400);
		expect(writes).toEqual([]);
	} finally {
		await admin.post('/manage?/save', { id: 'sabnzbd', url: services.sabnzbd, key: KEYS.sabnzbd });
	}
});

it('rejects unauthorized, stale and unsupported actions before writing', async () => {
	expect((await friend.post('/manage?/save', { id: 'nzbget', url, ...credentials })).status).toBe(403);
	expect((await act('nzbget', 'pause', friend)).status).toBe(403);
	expect((await act('nzbget-43', 'remove', friend)).status).toBe(403);
	for (const [id, op] of [['44', 'remove'], ['42', 'up'], ['999', 'remove'], ['43', 'explode'], ['43', 'again']])
		expect((await act('nzbget-' + id, op)).status).toBe(400);
	expect(writes).toEqual([]);
});

it('sanitizes errors, refuses saved password reuse on changed paths and handles RPC false', async () => {
	const test = (fields = {}) => admin.post('/manage?/test', { id: 'nzbget', url, ...fields });
	expect((await test({ url: url + '/elsewhere' })).status).toBe(400);
	const denied = await test({ ...credentials, secret: 'wrong' });
	expect(denied.html).toContain('NZBGet refused access');
	safe(denied.html);
	mode = 'bad';
	expect((await test()).html).toContain('Unexpected NZBGet response');
	mode = 'error';
	const failed = await save();
	expect(failed.html).toContain('NZBGet rejected');
	const page = await admin.go('/activity');
	expect(page.html).toContain('38 MB per second');
	safe(failed.html + page.html + app.log);
	mode = 'false';
	expect((await act('nzbget-43', 'remove')).html).toContain('NZBGet did not confirm');
});
