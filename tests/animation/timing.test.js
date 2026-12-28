import test from 'node:test';
import assert from 'node:assert/strict';
import { durationForSpeed, nextPhase } from '../../src/animation/timing.js';
import { MOVE_DURATIONS } from '../../src/config/constants.js';

test('animation timing maps known speeds', () => {
  assert.ok(durationForSpeed('slow') > durationForSpeed('fast'));
  assert.equal(MOVE_DURATIONS.slow,durationForSpeed(25));
  assert.equal(MOVE_DURATIONS.normal,durationForSpeed(50));
  assert.equal(MOVE_DURATIONS.fast,durationForSpeed(82));
  assert.equal(durationForSpeed(1),2600);
  assert.equal(durationForSpeed(100),550);
});

test('phase progression is deterministic', () => {
  assert.equal(nextPhase('transfer'), 'arrived');
  assert.equal(nextPhase('arrived'), 'processing');
});
