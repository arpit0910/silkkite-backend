import { watch } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
/** Directory watches survive editors that save by replacing a file. Runs never overlap. */
export async function watchCollectionFiles(paths, run, signal) {
    const files = [...new Set(paths.map((path) => resolve(path)))];
    const watchers = [];
    let timer;
    let running = false;
    let dirty = false;
    let active = Promise.resolve();
    const execute = async () => {
        if (signal.aborted)
            return;
        if (running) {
            dirty = true;
            return;
        }
        running = true;
        try {
            do {
                dirty = false;
                await run();
            } while (dirty && !signal.aborted);
        }
        finally {
            running = false;
        }
    };
    try {
        for (const directory of new Set(files.map(dirname))) {
            watchers.push(watch(directory, (_event, name) => {
                if (name && !files.some((file) => dirname(file) === directory && basename(file) === name.toString()))
                    return;
                if (timer)
                    clearTimeout(timer);
                timer = setTimeout(() => { if (running)
                    dirty = true;
                else
                    active = execute(); }, 200);
            }));
        }
        active = execute();
        await new Promise((resolveDone, reject) => {
            if (signal.aborted) {
                resolveDone();
                return;
            }
            signal.addEventListener('abort', () => resolveDone(), { once: true });
            for (const watcher of watchers)
                watcher.on('error', reject);
        });
    }
    finally {
        if (timer)
            clearTimeout(timer);
        for (const watcher of watchers)
            watcher.close();
        await active;
    }
}
//# sourceMappingURL=watch.js.map