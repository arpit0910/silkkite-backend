#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import dns from 'node:dns';
import { parseArgs } from 'node:util';
import { createLocalAgentServer } from './engines/local-agent/server.js';
import { LOCAL_AGENT_VERSION } from './engines/local-agent/version.js';
dns.setDefaultResultOrder('ipv4first');
const { values } = parseArgs({ options: { origin: { type: 'string', multiple: true }, 'allow-target': { type: 'string', multiple: true }, port: { type: 'string' }, version: { type: 'boolean' }, help: { type: 'boolean' }, check: { type: 'boolean' } } });
if (values.version) {
    console.log(LOCAL_AGENT_VERSION);
    process.exit(0);
}
if (values.help) {
    console.log('SilkKite local agent\n\nUsage: silkkite-agent [--origin https://your-site.example] [--port 4318] [--allow-target localhost]\n\n--origin and --allow-target may be repeated. Environment alternatives: LOCAL_AGENT_ALLOWED_ORIGINS, LOCAL_AGENT_ALLOWED_TARGETS, LOCAL_AGENT_PORT.\n--check validates configuration without starting the agent. --version prints the software version.\nUse NODE_EXTRA_CA_CERTS to trust a development CA before starting Node. TLS verification remains enabled unless changed on an individual saved request.');
    process.exit(0);
}
try {
    const origins = (values.origin ?? (process.env.LOCAL_AGENT_ALLOWED_ORIGINS || 'https://silkkite.arogio.com,http://localhost:5173,http://127.0.0.1:5173').split(',')).map(value => { const url = new URL(value.trim()); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
        throw new Error('Allowed origins must be HTTP or HTTPS sites without credentials.'); return url.origin; });
    const targets = (values['allow-target'] ?? (process.env.LOCAL_AGENT_ALLOWED_TARGETS || 'localhost,127.0.0.1,::1').split(',')).map(value => value.trim().toLowerCase()).filter(Boolean);
    const port = Number(values.port ?? process.env.LOCAL_AGENT_PORT ?? 4318);
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !origins.length || !targets.length || targets.some(target => target.includes('*') || target.includes('/')))
        throw new Error('Configure a port from 1–65535, explicit site origins and target hostnames.');
    if (values.check) {
        console.log(`Agent ${LOCAL_AGENT_VERSION}: configuration valid. Node ${process.versions.node}; port ${port}; ${origins.length} site origins; ${targets.length} target hosts. No network probe was performed.`);
        process.exit(0);
    }
    const token = randomBytes(32).toString('base64url');
    const server = createLocalAgentServer({ token, origins, targets });
    server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Stop the other agent or choose --port.` : 'Agent could not start. Check its port and configuration.'); process.exitCode = 1; });
    server.listen(port, '127.0.0.1', () => console.log(`SilkKite local agent ${LOCAL_AGENT_VERSION}: http://127.0.0.1:${port}\nPairing token (valid until this process stops): ${token}\nAllowed origins: ${origins.join(', ')}\nAllowed target hosts: ${targets.join(', ')}\nKeep this process running. Press Ctrl+C to stop.`));
    for (const signal of ['SIGINT', 'SIGTERM'])
        process.on(signal, () => { server.close(); server.closeAllConnections(); });
}
catch (error) {
    console.error(error instanceof Error ? error.message : 'Invalid local agent configuration.');
    process.exitCode = 1;
}
//# sourceMappingURL=cli-agent.js.map