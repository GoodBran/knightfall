import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fireTier, rewardFor } from '../src/rewards'

test('The flame and completion ring share each streak color until the next tier', () => {
  for (const [start, end, tier] of [
    [2, 4, 'ember'],
    [5, 9, 'volt'],
    [10, 24, 'orbit'],
    [25, 49, 'crown'],
    [50, 99, 'phoenix'],
    [100, 30000, 'prism'],
  ] as const) {
    for (const n of [start, end]) {
      assert.equal(rewardFor(n).tier, tier)
      assert.equal(fireTier(n), tier)
    }
  }
  for (const n of [0, 1]) assert.equal(rewardFor(n).tier, 'laurel')
})

test('Milestones recur every 25 solves and finish before auto-advance', () => {
  const big = []
  for (let n = 0; n <= 151; n++) {
    const reward = rewardFor(n)
    if (reward.milestone) big.push(n)
    assert.equal(reward.sound, reward.milestone ? reward.tier : 'solved')
    assert.ok(reward.duration + 230 < 2100)
  }
  assert.deepEqual(big, [3, 5, 10, 25, 50, 75, 100, 125, 150])
})

test('Each milestone has its own offline fanfare', () => {
  const tracks = [3, 5, 10, 25, 50, 100].map((n) =>
    readFileSync('public/audio/' + rewardFor(n).sound + '.wav'),
  )
  for (const [i, track] of tracks.entries()) {
    assert.equal(track.toString('ascii', 8, 12), 'WAVE')
    assert.ok(tracks.slice(0, i).every((other) => !track.equals(other)))
  }
})
