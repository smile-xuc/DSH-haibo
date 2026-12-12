import assert from 'node:assert/strict';
import test from 'node:test';
import { hasDirectHumanAuthority } from '../lib/index.js';

function agent(id, { origin, events, snapshotEvents } = {}) {
  const session = {
    header: origin === undefined ? {} : { origin },
    events,
    ...(snapshotEvents === undefined ? {} : { snapshotEvents }),
  };
  return { id, session };
}

function turn(events) {
  return [{ type: 'turn/start' }, ...events];
}

test('roots() still decides on hosts that expose it', () => {
  const root = agent('root', { events: turn([{ type: 'user/message', data: { source: { kind: 'user' } } }]) });
  const child = agent('child', { events: turn([{ type: 'user/message', data: { source: { kind: 'user' } } }]) });
  const ctx = { agents: { roots: () => [root] } };
  assert.equal(hasDirectHumanAuthority(ctx, { agent: root }), true);
  assert.equal(hasDirectHumanAuthority(ctx, { agent: child }), false);
});

test('0.3.0 registry: live non-subagent with snapshotEvents, not session.events', () => {
  const root = agent('root', {
    snapshotEvents: () => turn([{ type: 'user/message', data: { source: { kind: 'user' } } }]),
  });
  const child = agent('child', {
    origin: 'subagent',
    snapshotEvents: () => turn([{ type: 'user/message', data: { source: { kind: 'user' } } }]),
  });
  const ctx = { agents: { get: (id) => (id === 'root' ? root : undefined) } };
  assert.equal(hasDirectHumanAuthority(ctx, { agent: root }), true);
  assert.equal(hasDirectHumanAuthority(ctx, { agent: child }), false);
  assert.equal(hasDirectHumanAuthority(ctx, {}), false);
});

test('a closed turn or a non-user source is not direct human authority', () => {
  const closed = agent('root', {
    snapshotEvents: () => [
      ...turn([{ type: 'user/message', data: { source: { kind: 'user' } } }]),
      { type: 'turn/end' },
    ],
  });
  const goal = agent('goal', {
    snapshotEvents: () => turn([{ type: 'user/message', data: { source: { kind: 'goal' } } }]),
  });
  const ctx = { agents: { get: (id) => (id === 'root' ? closed : goal) } };
  assert.equal(hasDirectHumanAuthority(ctx, { agent: closed }), false);
  assert.equal(hasDirectHumanAuthority(ctx, { agent: goal }), false);
});
