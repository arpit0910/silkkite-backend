/** Directory watches survive editors that save by replacing a file. Runs never overlap. */
export declare function watchCollectionFiles(paths: string[], run: () => Promise<void>, signal: AbortSignal): Promise<void>;
