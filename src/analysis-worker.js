import './older.js'
// Do not transfer the mutable flight state to the worker.
import { analyse } from '../physics/analysis.js'
import { prepareApproach } from '../physics/approach.mjs'
self.onmessage = ({ data: { id, model, final } }) => {
  try {
    if (final) self.postMessage({ id, approach: prepareApproach(model) })
    else self.postMessage({ id, report: analyse(model) })
  } catch {
    self.postMessage({ id, error: true })
  }
}
