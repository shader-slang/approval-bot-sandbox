import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateStickyApproval } from './sticky-approval.mjs';

const { trustedFixtureActorIds, cases, forceClockFixture, revokeFixture } = JSON.parse(
    readFileSync(new URL('./observed-cases.json', import.meta.url), 'utf8'),
);

// The initial reviews were posted by the sandbox App. These replays take each
// reviewed SHA as a simulated human grant and isolate the subsequent provenance.
function check(label, fixture, expected, overrides = {}) {
    const result = evaluateStickyApproval({
        ...fixture,
        trustedActorIds: trustedFixtureActorIds,
        revoked: false,
        blockingReview: false,
        ...overrides,
    });
    assert.equal(result.reason, expected, label);
    assert.equal(result.eligible, expected === 'complete-trusted-chain', label);
    console.log(`${label} (PR #${fixture.pullRequest}): ${result.reason}`);
}

const human = cases['managed-human'];
const app = cases['managed-app'];
const rewind = cases['unmanaged-rewind'];
check('Two trusted pushes', human, 'complete-trusted-chain');
check('Out-of-order and repeated receipt', human, 'complete-trusted-chain', {
    updates: [...human.updates].reverse().concat(human.updates[0]),
});
check('Missing first receipt', human, 'missing-transition', { updates: human.updates.slice(1) });
check('App push followed by a human', app, 'untrusted-update-actor');
check('Built-in Actions bot push', cases['managed-actions'], 'untrusted-update-actor');
check('Unprotected branch returned to the approved SHA', rewind, 'source-ref-not-protected', { updates: [] });
check('Observed force-push would disqualify any grant', rewind, 'ref-reset-or-replacement', { protectedSource: true });

assert.equal(revokeFixture.pullRequest, human.pullRequest);
check('Trusted chain after the recorded revoke command', human, 'grant-revoked', { revoked: true });
check('Trusted chain with a simulated blocking review', human, 'changes-requested', { blockingReview: true });

// This shows a case a cooldown can reject. Acceptance needs independently
// verified head continuity and an event source whose delays are accounted for.
const elapsedMs = Date.parse(forceClockFixture.commentCreatedAt) - Date.parse(forceClockFixture.pushDeliveryAt);
assert.ok(elapsedMs >= 0 && elapsedMs < 5 * 60 * 1000, 'expected a recent observed push');
console.log(`Force command clock fixture (PR #${forceClockFixture.pullRequest}): recent receipt, ${Math.floor(elapsedMs / 1000)} seconds before command`);
