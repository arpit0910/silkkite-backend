import { randomBytes } from 'node:crypto';
import dns from 'node:dns';
import { createLocalAgentServer } from './engines/local-agent/server.js';
dns.setDefaultResultOrder('ipv4first');
const token = randomBytes(32).toString('base64url');
const origins = (process.env.LOCAL_AGENT_ALLOWED_ORIGINS || 'https://silkkite.arogio.com,http://localhost:5173,http://127.0.0.1:5173').split(',').map(value => new URL(value.trim()).origin);
const targets = (process.env.LOCAL_AGENT_ALLOWED_TARGETS || 'localhost,127.0.0.1,::1').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
const port = Number(process.env.LOCAL_AGENT_PORT || 4318);
const server = createLocalAgentServer({ token, origins, targets });
server.listen(port, '127.0.0.1', () => { console.log(`SilkKite local agent: http://127.0.0.1:${port}\nPairing token (valid until this process stops): ${token}\nAllowed origins: ${origins.join(', ')}\nAllowed target hosts: ${targets.join(', ')}`); });
for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => { server.close(); server.closeAllConnections(); });
//# sourceMappingURL=cli-agent.js.map