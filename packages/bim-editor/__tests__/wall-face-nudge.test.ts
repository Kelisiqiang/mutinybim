/** @jest-environment jsdom */
import * as kernel from '@permitzip/bim-kernel'
import { SERVER_FEATURES } from '@permitzip/bim-sync'
import { createShowcaseDemoModel } from '@permitzip/bim-first-party/seed'
import { ModelSession } from '../src/editor/model-session'

const wallPanel = 'ac-201-W03'
const cloud = 'ac-201-C01'
let model: kernel.ModelState

beforeAll(() => {
  model = createShowcaseDemoModel('wall-nudge')
}, 90000)

function connected(features: readonly string[]) {
  const session = new ModelSession(
    document.createElement('div'),
    { id: 'eng', name: 'Engineer', kind: 'human' },
    {} as unknown as ConstructorParameters<typeof ModelSession>[2],
    async () => null,
  )
  const submit = jest.fn(() => null)
  Object.assign(session, {
    kernel, accepted: model, view: model, status: 'live', submit,
    client: { serverProtocolOf: () => ({ features }) },
    redraw: () => {},
  })
  const preview = () => (session as unknown as { preview: kernel.ModelState | null }).preview
  return { session, submit, preview }
}

it('previews a wall-face nudge using the negotiated features and saves only on flush', () => {
  const { session, submit, preview } = connected(SERVER_FEATURES)
  expect(session.nudgeSelection([wallPanel], 'ArrowRight', false)).toMatch(/^Nudged/)
  expect(preview()?.elements[wallPanel]).toMatchObject({
    position: { x: expect.closeTo(2765.4) },
    host: { kind: 'wall_face', elementId: 'w-l2-wet', stationMm: expect.closeTo(2765.4), side: -1 },
  })
  expect(session.cancelNudge()).toBe(true)
  expect(preview()).toBeNull()
  expect(model.elements[wallPanel]).toMatchObject({ position: { x: 2740 }, host: { stationMm: 2740 } })
  expect(submit).not.toHaveBeenCalled()
  session.nudgeSelection([wallPanel], 'ArrowRight', false)
  session.flushNudge()
  session.flushNudge()
  expect(submit).toHaveBeenCalledTimes(1)
  expect(submit).toHaveBeenCalledWith({ type: 'move_elements', ids: [wallPanel], delta: { x: 25.4, y: 0 } })
})

it('still refuses a changed wall host on an older server while a plane-hosted part can move', () => {
  const { session, submit, preview } = connected(SERVER_FEATURES.filter(f => f !== kernel.PARTS_WALL_FACE_HOST_FEATURE))
  expect(session.nudgeSelection([wallPanel], 'ArrowRight', false)).toMatch(/older version/)
  expect(session.cancelNudge()).toBe(false)
  expect(preview()).toBeNull()
  expect(session.nudgeSelection([cloud], 'ArrowRight', false)).toMatch(/^Nudged/)
  expect(preview()?.elements[cloud]).toMatchObject({ position: { x: expect.closeTo(2415.4) } })
  expect(session.cancelNudge()).toBe(true)
  expect(submit).not.toHaveBeenCalled()
})
