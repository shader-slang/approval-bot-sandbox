import assert from 'node:assert/strict';
import test from 'node:test';

import { evaluateStickyApproval } from './sticky-approval.mjs';

const approved = '1'.repeat(40);
const first = '2'.repeat(40);
const second = '3'.repeat(40);
const third = '4'.repeat(40);
const humanAlice = 123;
const humanBob = 456;
const app = 789;

function push(before, after, properties = {}) {
    return {
        before,
        after,
        senderId: humanAlice,
        senderType: 'User',
        forced: false,
        created: false,
        deleted: false,
        ...properties,
    };
}

function evaluate(properties = {}) {
    return evaluateStickyApproval({
        approvedHead: approved,
        currentHead: second,
        trustedActorIds: [humanAlice, humanBob],
        updates: [push(approved, first), push(first, second, { senderId: humanBob })],
        protectedSource: true,
        revoked: false,
        blockingReview: false,
        ...properties,
    });
}

function assertDenied(reason, properties) {
    assert.deepEqual(evaluate(properties), { eligible: false, reason });
}

test('two trusted users may advance an approved protected head', () => {
    assert.deepEqual(evaluate(), {
        eligible: true,
        reason: 'complete-trusted-chain',
        updateCount: 2,
    });
});

test('out-of-order and duplicate receipts still describe one chain', () => {
    const firstPush = push(approved, first);
    const secondPush = push(first, second, { senderId: humanBob });
    assert.equal(evaluate({ updates: [secondPush, firstPush, { ...firstPush }] }).updateCount, 2);
});

test('a missing middle push cannot be inferred from the final tip', () => {
    assertDenied('missing-transition', {
        currentHead: third,
        updates: [push(approved, first), push(second, third)],
    });
});

test('a later human push cannot cover an App push', () => {
    assertDenied('untrusted-update-actor', {
        updates: [push(approved, first, { senderId: app, senderType: 'Bot' }), push(first, second)],
    });
});

test('a Bot sender is ineligible even if its numeric ID appears in the roster', () => {
    assertDenied('untrusted-update-actor', {
        trustedActorIds: [app, humanAlice],
        updates: [push(approved, first, { senderId: app, senderType: 'Bot' }), push(first, second)],
    });
});

test('a non-member user cannot advance a qualifying grant', () => {
    assertDenied('untrusted-update-actor', {
        updates: [push(approved, first, { senderId: 999 }), push(first, second)],
    });
});

test('ambiguous successors or sender attribution deny the grant', () => {
    assertDenied('conflicting-updates', {
        updates: [push(approved, first), push(approved, second)],
    });
    assertDenied('conflicting-updates', {
        updates: [push(approved, first), push(approved, first, { senderId: humanBob })],
    });
});

test('an observation beyond the claimed current head must be reconciled first', () => {
    assertDenied('unconnected-updates', {
        updates: [push(approved, first), push(first, second), push(second, third)],
    });
});

test('revocation and an active change request each block renewal', () => {
    assertDenied('grant-revoked', { revoked: true });
    assertDenied('changes-requested', { blockingReview: true });
    assertDenied('unknown-review-state', { blockingReview: undefined });
});

test('a source ref outside managed protection might move away and back invisibly', () => {
    assertDenied('source-ref-not-protected', {
        currentHead: approved,
        updates: [],
        protectedSource: false,
    });
});

test('a return to the approved SHA with observed destructive activity denies renewal', () => {
    assertDenied('ref-reset-or-replacement', {
        currentHead: approved,
        updates: [push(approved, first), push(first, approved, { forced: true })],
    });
    for (const flags of [{ created: true }, { deleted: true }]) {
        assertDenied('ref-reset-or-replacement', { updates: [push(approved, first, flags)] });
    }
});

test('an impossible cycle or an unconsumed round trip is rejected', () => {
    const updates = [push(approved, first), push(first, approved)];
    assertDenied('cyclic-updates', { updates });
    assertDenied('unconnected-updates', { currentHead: approved, updates });
});

test('incomplete update data denies renewal', () => {
    assertDenied('missing-updates', { updates: undefined });
    assertDenied('unknown-update-kind', { updates: [push(approved, first, { forced: undefined })] });
    assertDenied('invalid-update', { updates: [push(approved, '0'.repeat(40))] });
});

test('an unchanged protected head requires no push receipts', () => {
    assert.equal(evaluate({ currentHead: approved, updates: [] }).updateCount, 0);
});

test('an incomplete trusted roster denies renewal', () => {
    assertDenied('invalid-trusted-actors', { trustedActorIds: new Array(1) });
});
