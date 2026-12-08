export interface CollectionReview {
    id: string;
    organisationId: string;
    sourceCollectionId: string;
    targetCollectionId: string;
    title: string;
    status: 'open' | 'merged';
    createdBy: string;
    createdById: string;
    createdAt: string;
    sourceFingerprint: string;
    targetFingerprint: string;
    approvals: Array<{
        userId: string;
        email: string;
        approvedAt: string;
    }>;
    comments: Array<{
        id: string;
        userId: string;
        email: string;
        text: string;
        createdAt: string;
    }>;
    ci: {
        status: 'not-run' | 'pending' | 'passed' | 'failed';
        url?: string;
        recordedBy?: string;
    };
    diff: {
        added: ReviewItem[];
        modified: ReviewItem[];
        removed: ReviewItem[];
    };
}
export interface ReviewItem {
    name: string;
    method: string;
    urlTemplate: string;
    changes?: string[];
}
