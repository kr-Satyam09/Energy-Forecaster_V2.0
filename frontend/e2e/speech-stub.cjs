// A stand-in for the browser's speech engine (headless browsers have no voices): it records what
// would be said, with which language and speed, and "finishes" each sentence after a short pause.
module.exports = `(() => {
  const said = []; window.__said = said
  const voices = [{ name: 'Microsoft David', lang: 'en-US', localService: true, default: true, voiceURI: 'david' },
                  { name: 'Google US English', lang: 'en-US', localService: false, default: false, voiceURI: 'Google US English' },
                  { name: 'Google UK English Female', lang: 'en-GB', localService: false, default: false, voiceURI: 'Google UK English Female' },
                  { name: 'Google UK English Male', lang: 'en-GB', localService: false, default: false, voiceURI: 'Google UK English Male' },
                  { name: 'Test Hindi', lang: 'hi-IN', localService: true, default: false, voiceURI: 'hi' }]
  let timer = null, current = null
  const ss = {
    speaking: false, pending: false, paused: false,
    getVoices: () => voices,
    speak(u) {
      current = u; said.push({ text: u.text, lang: u.lang, rate: u.rate, voice: u.voice && u.voice.name })
      setTimeout(() => { u.onstart && u.onstart({}); timer = setTimeout(() => { if (current === u) { current = null; u.onend && u.onend({}) } }, 250) }, 10)
    },
    cancel() { clearTimeout(timer); const u = current; current = null; if (u && u.onerror) u.onerror({ error: 'interrupted' }) },
    pause() {}, resume() {}, addEventListener() {}, removeEventListener() {},
  }
  Object.defineProperty(window, 'speechSynthesis', { value: ss, configurable: true })
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.voice = null } }
})()`
