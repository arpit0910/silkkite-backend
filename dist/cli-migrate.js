import { SqliteStorage } from './storage/sqlite-storage.js';
const dbPath = process.env.SQLITE_DB_PATH ?? './.postpecker-data/postpecker.sqlite';
const storage = new SqliteStorage(dbPath);
const workspaces = storage.listWorkspaces();
storage.close();
console.log(`SQLite migrations verified at ${dbPath} (${workspaces.length} workspace(s)).`);
//# sourceMappingURL=cli-migrate.js.map