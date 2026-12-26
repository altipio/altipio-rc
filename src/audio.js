import { asset } from './device.js'
// User interaction is required before a browser will start an AudioContext.
export class Engine {
  unlock() {
    if (!window.AudioContext || this.disabled) return
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
      return
    }
    this.start().catch(() => {
      this.disabled = true
      this.ctx?.close()
    })
  }
  // Release the audio hardware while another application is in front.
  sleep(value) {
    if (!this.ctx || this.disabled) return
    ;(value ? this.ctx.suspend() : this.ctx.resume()).catch(() => {})
  }
  async start() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' })
    await this.ctx.audioWorklet.addModule(asset('engine-worklet.js'))
    this.node = new AudioWorkletNode(this.ctx, 'rc-sound', { numberOfInputs: 0, outputChannelCount: [2] })
    this.node.connect(this.ctx.destination)
  }
  update(s, level, view, onboard) {
    if (!this.node) return
    const p = s.a.prop
    const reset = this.flight !== s || this.camera !== view.mode
    this.flight = s
    this.camera = view.mode
    this.node.port.postMessage({
      rps: s.omega / (2 * Math.PI),
      load: Math.min(1, Math.max(0, s.thrust) / 14),
      tip: Math.min(1.1, (s.omega * p.R) / 165),
      air: Math.min(1.4, s.speed / 28),
      dist: onboard ? 2 : view.audioDistance,
      blades: p.blades,
      poles: p.poles,
      pan: onboard ? 0 : view.pan,
      wind: Math.min(1, s.atm.speed / 9),
      level,
      reset,
    })
  }
}
