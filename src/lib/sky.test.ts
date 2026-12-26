import assert from 'node:assert/strict'
import test from 'node:test'
import { festivalOn, layoutSky, moonFullness, moonPath } from './sky.ts'

test('the moon is dark a month out, half way at 15 days and full on the day', () => {
  assert.equal(moonFullness(90), 0)
  assert.equal(moonFullness(15), 0.5)
  assert.equal(moonFullness(0), 1)
  assert.equal(moonFullness(-3), 1)
  assert.match(moonPath(1, 50, 40), /A40\.00 40 0 0 1/)
  assert.match(moonPath(0, 50, 40), /A40\.00 40 0 0 0/)
})

test('dates never move, dearer charges sit higher and nothing overlaps', () => {
  const box = { width: 320, height: 160, size: 28 }
  const [near, far, cheap] = layoutSky(
    [{ daysLeft: 0, toman: 2_000_000 }, { daysLeft: 29, toman: 500_000 }, { daysLeft: 15, toman: 90_000 }],
    box,
  )
  assert.equal(near.x, 16)
  assert.equal(far.x, 304)
  assert.ok(near.y < far.y && far.y < cheap.y)

  const sameDay = layoutSky(Array.from({ length: 4 }, () => ({ daysLeft: 7, toman: 100_000 })), box)
  assert.equal(new Set(sameDay.map((p) => p.x)).size, 1)
  sameDay.forEach((a, i) => sameDay.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.y - b.y) >= 31)))
  assert.ok(sameDay.every((p) => p.y >= 16 && p.y <= 144))
})

test('one charge, or a day with more charges than fit, still gets a finite place', () => {
  assert.deepEqual(layoutSky([], { width: 320, height: 160, size: 28 }), [])
  assert.equal(layoutSky([{ daysLeft: 3, toman: 0 }], { width: 320, height: 160, size: 28 })[0].y, 80)
  const crowd = layoutSky(Array.from({ length: 20 }, () => ({ daysLeft: 3, toman: 1 })), { width: 320, height: 160, size: 28 })
  assert.ok(crowd.every((p) => Number.isFinite(p.y)))
})

test('the sky dresses up for Yalda and Nowruz only', () => {
  assert.equal(festivalOn({ month: 9, day: 30 }), 'yalda')
  assert.equal(festivalOn({ month: 10, day: 1 }), null)
  assert.equal(festivalOn({ month: 12, day: 29 }), 'nowruz')
  assert.equal(festivalOn({ month: 1, day: 13 }), 'nowruz')
  assert.equal(festivalOn({ month: 1, day: 14 }), null)
})
