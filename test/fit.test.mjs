import test from 'node:test'
import assert from 'node:assert/strict'
import { fitDurations } from '../public/fit.js'

const sum = (values) => Math.round(values.reduce((acc, v) => acc + v, 0) * 10) / 10

test('fitDurations: пропорционально, сумма строго равна цели', () => {
  const source = [3, 2.2, 2.5, 0.8, 2.2]
  const result = fitDurations(source, 20)
  assert.equal(result.length, 5)
  assert.equal(sum(result), 20)
  assert.ok(result.every((v) => v >= 0.3))
  for (const [big, small] of [[0, 1], [0, 2], [2, 1], [4, 3]]) {
    assert.ok(result[big] >= result[small], `кадр ${big} не меньше кадра ${small}`)
  }
})

test('fitDurations: поровну и один кадр', () => {
  const even = fitDurations([1, 10, 1], 15, 'evenly')
  assert.deepEqual(even, [5, 5, 5])
  assert.deepEqual(fitDurations([4.4], 12.3), [12.3])
  assert.equal(sum(fitDurations([2, 2, 2, 2], 20)), 20)
})

test('fitDurations: края — пустой список, нулевые веса, маленькая цель', () => {
  assert.deepEqual(fitDurations([], 20), [])
  assert.throws(() => fitDurations([1, 2], 0), /больше нуля/)
  const zero = fitDurations([0, 0, 0], 12)
  assert.deepEqual(zero, [4, 4, 4])
  const tiny = fitDurations([1, 1, 1, 1, 1], 1)
  assert.equal(sum(tiny), 1)
  assert.ok(tiny.every((v) => v >= 0.2))
})
