/**
 * Shared helpers: deadline signals must keep a pending wait observable on every
 * supported Node version (AbortSignal.timeout uses an unref'd timer), and a
 * single caller's abort must not disturb a shared promise.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDeadline, raceWithAbort } from '../lib/shared/guards.js'

test('createDeadline aborts a pending wait with a TIMEOUT reason', async () => {
  const deadline = createDeadline(20)
  try {
    const outcome = await new Promise((resolve) => {
      deadline.signal.addEventListener('abort', () => resolve('aborted'), { once: true })
    })
    assert.equal(outcome, 'aborted')
    assert.equal(deadline.signal.aborted, true)
    assert.equal(deadline.signal.reason.code, 'TIMEOUT')
  } finally {
    deadline.dispose()
  }
})

test('createDeadline links a parent signal and does not fire after dispose', async () => {
  const parent = new AbortController()
  const linked = createDeadline(10_000, { signal: parent.signal })
  parent.abort(new Error('caller cancelled'))
  assert.equal(linked.signal.aborted, true, 'the parent abort must reach the deadline signal')
  linked.dispose()

  const disposed = createDeadline(20)
  disposed.dispose()
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.equal(disposed.signal.aborted, false, 'a disposed deadline must not fire later')
})

test('raceWithAbort rejects one waiter while the shared promise still settles', async () => {
  let release
  const shared = new Promise((resolve) => { release = resolve })
  const controller = new AbortController()
  const waiter = raceWithAbort(shared, controller.signal)
  controller.abort()
  await assert.rejects(waiter, (error) => error.code === 'ABORTED')
  release('done')
  assert.equal(await shared, 'done', 'the shared work is untouched by the cancelled waiter')
})