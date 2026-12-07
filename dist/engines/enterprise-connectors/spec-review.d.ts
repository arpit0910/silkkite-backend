export declare function reviewSpecChanges(saved: string, draft: string): {
    comparable: boolean;
    changes: {
        endpoint: string;
        kind: "added" | "removed" | "changed";
        attention: boolean;
        details: string[];
    }[];
    message: string;
};
