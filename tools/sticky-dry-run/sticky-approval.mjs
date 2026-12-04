const commitPattern = /^[0-9a-f]{40}$/;
const missingCommit = '0'.repeat(40);

function isCommit(value) {
    return typeof value === 'string' && commitPattern.test(value) && value !== missingCommit;
}

function isUserId(value) {
    return Number.isSafeInteger(value) && value > 0;
}

function ineligible(reason) {
    return { eligible: false, reason };
}

/**
 * Evaluate a recorded approval against a snapshot of a single PR's source ref.
 *
 * The caller supplies evidence for this exact ref, from the approved commit
 * through the current head. The caller verifies the scope and authenticity of
 * delivery records and resolves the approval, review state, and actor trust.
 * The protectedSource flag attests that the ref could only move forward
 * throughout this interval, with no actor allowed to delete or reset it.
 *
 * This function evaluates a snapshot. An approval writer would need to check
 * that the snapshot still applies and submit the exact evaluated commit.
 */
export function evaluateStickyApproval(input) {
    const {
        approvedHead,
        currentHead,
        trustedActorIds,
        updates,
        protectedSource,
        revoked,
        blockingReview,
    } = input ?? {};

    if (revoked === true) return ineligible('grant-revoked');
    if (blockingReview === true) return ineligible('changes-requested');
    if (revoked !== false || blockingReview !== false) return ineligible('unknown-review-state');
    if (protectedSource !== true) return ineligible('source-ref-not-protected');
    if (!isCommit(approvedHead) || !isCommit(currentHead)) return ineligible('invalid-head');
    if (!Array.isArray(trustedActorIds) || ![...trustedActorIds].every(isUserId)) {
        return ineligible('invalid-trusted-actors');
    }
    if (!Array.isArray(updates)) return ineligible('missing-updates');

    const trustedActors = new Set(trustedActorIds);
    const nextUpdateByCommit = new Map();
    for (const update of updates) {
        if (!update) return ineligible('invalid-update');
        const { before, after, senderId, senderType, forced, created, deleted } = update;
        if (forced === true || created === true || deleted === true) {
            return ineligible('ref-reset-or-replacement');
        }
        if (forced !== false || created !== false || deleted !== false) {
            return ineligible('unknown-update-kind');
        }
        if (!isCommit(before) || !isCommit(after) || before === after) {
            return ineligible('invalid-update');
        }
        if (senderType !== 'User' || !trustedActors.has(senderId)) {
            return ineligible('untrusted-update-actor');
        }

        const previousUpdate = nextUpdateByCommit.get(before);
        if (previousUpdate && (previousUpdate.after !== after || previousUpdate.senderId !== senderId)) {
            return ineligible('conflicting-updates');
        }
        nextUpdateByCommit.set(before, { after, senderId });
    }

    // Delivery order is immaterial. Each accepted push must join the approved
    // commit to the next observed tip without leaving extra pushes unexplained.
    let commit = approvedHead;
    const visitedCommits = new Set();
    while (commit !== currentHead) {
        if (visitedCommits.has(commit)) return ineligible('cyclic-updates');
        const update = nextUpdateByCommit.get(commit);
        if (!update) return ineligible('missing-transition');
        visitedCommits.add(commit);
        commit = update.after;
    }
    if (visitedCommits.size !== nextUpdateByCommit.size) return ineligible('unconnected-updates');

    return { eligible: true, reason: 'complete-trusted-chain', updateCount: visitedCommits.size };
}
