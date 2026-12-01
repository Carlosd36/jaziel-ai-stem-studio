import { bindSave } from './audio-library.js'

const element = id => document.getElementById(id)
const form = element('spot')
const status = element('spot-status')
const script = element('script')
const generate = element('generate')
let worker, outputURL, savedSpot
bindSave(element('library-spot'), status, () => savedSpot)
const profiles = {
  radio: { low: 85, high: 13500, presence: 2.5, ratio: 3.5, rms: 0.15 },
  perifoneo: { low: 155, high: 6500, presence: 4, ratio: 4.5, rms: 0.17 },
  natural: { low: 65, high: 15000, presence: 0, ratio: 2, rms: 0.12 }
}

const effectIds = ['bass', 'mid', 'treble', 'echo', 'echo-time', 'reverb', 'drive']
const effectControls = effectIds.map(element)
const sourceMode = element('voice-source')
const monitor = element('monitor')
const record = element('record')
const stopRecording = element('stop-recording')
let recording, rawURL, recorder, stream, liveContext, liveInput, liveBus, timer
let busy = false

function readEffects() {
  return Object.fromEntries(effectControls.map(control => [control.id, Number(control.value)]))
}

function updateMonitor() {
  if (!liveContext) return
  liveInput.disconnect()
  liveBus?.disconnect()
  liveBus = null
  if (!monitor.checked) return
  liveBus = liveContext.createGain()
  liveBus.gain.value = 0.3
  const limiter = liveContext.createDynamicsCompressor()
  liveBus.connect(limiter).connect(liveContext.destination)
  voiceEffects(liveContext, liveInput, readEffects(), liveBus)
}

sourceMode.onchange = () => {
  const mic = sourceMode.value === 'mic'
  element('open-mic').hidden = mic
  element('mic-panel').hidden = !mic
  element('ai-fields').hidden = mic
  script.required = !mic
  generate.textContent = mic ? 'Aplicar efectos y generar spot' : 'Generar spot'
}

function releaseMic() {
  clearTimeout(timer)
  stream?.getTracks().forEach(track => track.stop())
  liveContext?.close().catch(() => {})
  stream = liveContext = liveInput = liveBus = recorder = null
  stopRecording.disabled = true
  record.disabled = sourceMode.disabled = generate.disabled = false
}

monitor.onchange = () => {
  liveContext?.resume().catch(() => {})
  updateMonitor()
}

record.onclick = async () => {
  if (busy || recorder || record.disabled) return
  record.disabled = sourceMode.disabled = generate.disabled = true
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      throw new Error('Este navegador no permite grabar desde esta página.')
    }
    liveContext = new AudioContext()
    liveContext.resume().catch(() => {})
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    liveInput = liveContext.createMediaStreamSource(stream)
    const chunks = []
    const current = new MediaRecorder(stream)
    recorder = current
    current.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    current.onerror = () => {
      current.onstop = null
      releaseMic()
      status.textContent = 'No se pudo grabar el audio.'
    }
    current.onstop = () => {
      const blob = new Blob(chunks, { type: current.mimeType })
      releaseMic()
      if (!blob.size) {
        status.textContent = 'La grabación quedó vacía. Intenta de nuevo.'
        return
      }
      recording = blob
      if (rawURL) URL.revokeObjectURL(rawURL)
      rawURL = URL.createObjectURL(recording)
      const raw = element('raw-recording')
      raw.src = rawURL
      raw.hidden = false
      status.textContent = 'Grabación lista. Ajusta los efectos y genera el spot.'
    }
    updateMonitor()
    current.start(250)
    stopRecording.disabled = false
    status.textContent = 'Grabando… Máximo 2 minutos.'
    timer = setTimeout(() => { if (current.state === 'recording') current.stop() }, 120000)
  } catch (error) {
    releaseMic()
    status.textContent = 'No se pudo abrir el micrófono. ' + (error.name === 'NotAllowedError'
      ? 'Revisa el permiso de micrófono del navegador para este blog.'
      : error.message)
  }
}
element('open-mic').onclick = () => {
  if (busy) return
  sourceMode.value = 'mic'
  sourceMode.onchange()
  record.focus()
  record.onclick()
}
stopRecording.onclick = () => {
  if (recorder?.state === 'recording') recorder.stop()
}
window.addEventListener('pagehide', releaseMic)

for (const control of effectControls) {
  control.oninput = () => {
    element(control.id + '-value').value = control.value
    updateMonitor()
  }
}
element('reset-effects').onclick = () => {
  for (const control of effectControls) {
    control.value = control.defaultValue
    control.oninput()
  }
}

element('draft').onclick = () => {
  const subject = element('subject').value.trim()
  const message = element('message').value.trim()
  const contact = element('contact').value.trim()
  if (!subject) {
    status.textContent = 'Escribe el nombre del producto, evento o negocio.'
    element('subject').focus()
    return
  }
  const sentence = text => /[.!?…]$/.test(text) ? text : text + '.'
  const draft = ['¡Descubre ' + subject.replace(/[.!?]+$/, '') + '!', message, contact].filter(Boolean)
  script.value = draft.map(sentence).join(' ')
  status.textContent = 'Guion listo para editar.'
  script.focus()
}

function narrate(settings) {
  if (!worker) worker = new Worker('./spot-voice.js', { type: 'module' })
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.error) reject(new Error(data.error))
      else if (data.samples) resolve(data)
      else status.textContent = data.status
    }
    worker.onerror = () => {
      worker.terminate()
      worker = null
      reject(new Error('No se pudo cargar el motor de voz. Comprueba tu conexión.'))
    }
    worker.postMessage(settings)
  })
}

form.onsubmit = async event => {
  event.preventDefault()
  if (busy || generate.disabled) return
  const mic = sourceMode.value === 'mic'
  if (mic && !recording) {
    status.textContent = 'Graba tu voz antes de generar el spot.'
    return
  }
  const text = script.value.trim()
  if (!mic && !text) {
    script.focus()
    return
  }
  const music = element('music').files[0]
  const musicVolume = Number(element('music-volume').value) / 100
  const profile = profiles[element('finish').value]
  const effects = readEffects()
  busy = true
  generate.disabled = sourceMode.disabled = record.disabled = true
  element('result').hidden = true
  status.textContent = 'Preparando el audio…'
  try {
    if (music?.size > 30 * 1024 * 1024) throw new Error('El fondo musical debe pesar hasta 30 MB.')
    const { samples, rate } = mic ? await decodeRecording(recording) : await narrate({ script: text, voice: element('voice').value, speed: Number(element('speed').value) })
    if (!rate || !samples.length) throw new Error('El motor no devolvió audio.')
    status.textContent = 'Mezclando el spot…'
    const result = await mix(samples, rate, music, musicVolume, profile, effects)
    if (outputURL) URL.revokeObjectURL(outputURL)
    const wav = encodeWav(result, profile.rms)
    const name = element('subject').value.trim() || 'Cuña ' + new Date().toLocaleTimeString('es-PE').replaceAll(':', '-')
    savedSpot = { blob: wav, name, type: 'Cuña o spot' }
    outputURL = URL.createObjectURL(wav)
    element('player').src = outputURL
    element('download').href = outputURL
    element('result').hidden = false
    status.textContent = 'Spot listo · ' + Math.round(result.duration) + ' s'
  } catch (error) {
    status.textContent = 'No se pudo generar el spot. ' + error.message
  } finally {
    busy = false
    generate.disabled = sourceMode.disabled = record.disabled = false
  }
}

async function decodeRecording(blob) {
  const decoder = new OfflineAudioContext(1, 1, 44100)
  const audio = await decoder.decodeAudioData(await blob.arrayBuffer())
  const samples = audio.getChannelData(0).slice()
  if (audio.numberOfChannels > 1) {
    const right = audio.getChannelData(1)
    for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] + right[i]) / 2
  }
  return { samples, rate: audio.sampleRate }
}

function voiceEffects(context, input, settings, destination = context.destination) {
  let signal = input
  for (const [type, frequency, gain] of [
    ['lowshelf', 220, settings.bass],
    ['peaking', 1250, settings.mid],
    ['highshelf', 4500, settings.treble]
  ]) {
    const band = context.createBiquadFilter()
    band.type = type
    band.frequency.value = frequency
    band.Q.value = 0.85
    band.gain.value = gain
    signal = signal.connect(band)
  }
  if (settings.drive) {
    const shape = context.createWaveShaper()
    const drive = 1 + settings.drive / 10
    const curve = new Float32Array(2049)
    for (let i = 0; i < curve.length; i++) {
      const x = 2 * i / (curve.length - 1) - 1
      curve[i] = Math.tanh(drive * x) / drive
    }
    shape.curve = curve
    shape.oversample = '2x'
    const parallel = context.createGain()
    const dry = context.createGain()
    const wet = context.createGain()
    wet.gain.value = settings.drive / 60
    dry.gain.value = 1 - wet.gain.value
    signal.connect(dry).connect(parallel)
    signal.connect(shape).connect(wet).connect(parallel)
    signal = parallel
  }
  signal.connect(destination)
  if (settings.echo) {
    for (let repeat = 1; repeat <= 3; repeat++) {
      const delay = context.createDelay(2)
      delay.delayTime.value = settings['echo-time'] / 1000 * repeat
      const level = context.createGain()
      level.gain.value = settings.echo / 100 * 0.45 ** (repeat - 1)
      signal.connect(delay).connect(level).connect(destination)
    }
  }
  if (settings.reverb) {
    const room = context.createConvolver()
    const length = Math.round(context.sampleRate * 0.65)
    const impulse = context.createBuffer(2, length, context.sampleRate)
    let state = 42
    for (let channel = 0; channel < 2; channel++) {
      const samples = impulse.getChannelData(channel)
      for (let i = 0; i < length; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0
        samples[i] = (state / 2147483648 - 1) * (1 - i / length) ** 3
      }
    }
    room.buffer = impulse
    const wet = context.createGain()
    wet.gain.value = settings.reverb / 100
    signal.connect(room).connect(wet).connect(destination)
  }
}

async function mix(samples, rate, music, volume, profile, effects) {
  const duration = samples.length / rate
  const sampleRate = 44100
  const lead = music ? 0.5 : 0.1
  const tail = Math.max(
    music ? 0.8 : 0.15,
    effects.echo ? 3 * effects['echo-time'] / 1000 + 0.15 : 0,
    effects.reverb ? 0.8 : 0
  )
  const offline = new OfflineAudioContext(2, Math.ceil((duration + lead + tail) * sampleRate), sampleRate)
  const voice = offline.createBufferSource()
  voice.buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate: rate })
  voice.buffer.copyToChannel(samples, 0)
  const lowCut = offline.createBiquadFilter()
  lowCut.type = 'highpass'
  lowCut.frequency.value = profile.low
  lowCut.Q.value = 0.707
  const presence = offline.createBiquadFilter()
  presence.type = 'peaking'
  presence.frequency.value = 2700
  presence.Q.value = 0.85
  presence.gain.value = profile.presence
  const highCut = offline.createBiquadFilter()
  highCut.type = 'lowpass'
  highCut.frequency.value = profile.high
  highCut.Q.value = 0.707
  const compressor = offline.createDynamicsCompressor()
  compressor.threshold.value = -22
  compressor.knee.value = 12
  compressor.ratio.value = profile.ratio
  compressor.attack.value = 0.006
  compressor.release.value = 0.14
  voice.connect(lowCut).connect(presence).connect(highCut).connect(compressor)
  voiceEffects(offline, compressor, effects)
  voice.start(lead)
  if (music) {
    const background = offline.createBufferSource()
    background.buffer = await offline.decodeAudioData(await music.arrayBuffer())
    background.loop = true
    const gain = offline.createGain()
    gain.gain.setValueAtTime(0, 0)
    gain.gain.linearRampToValueAtTime(volume, lead * 0.55)
    gain.gain.linearRampToValueAtTime(volume * 0.4, lead)
    gain.gain.setValueAtTime(volume * 0.4, lead + duration)
    gain.gain.linearRampToValueAtTime(volume, lead + duration + tail * 0.3)
    gain.gain.linearRampToValueAtTime(0, lead + duration + tail)
    background.connect(gain).connect(offline.destination)
    background.start()
  }
  return offline.startRendering()
}

function encodeWav(audio, targetRms) {
  const bytes = audio.length * 4
  const wav = new DataView(new ArrayBuffer(44 + bytes))
  const write = (at, str) => [...str].forEach((character, index) => wav.setUint8(at + index, character.charCodeAt(0)))
  write(0, 'RIFF')
  wav.setUint32(4, 36 + bytes, true)
  write(8, 'WAVEfmt ')
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true)
  wav.setUint16(22, 2, true)
  wav.setUint32(24, audio.sampleRate, true)
  wav.setUint32(28, audio.sampleRate * 4, true)
  wav.setUint16(32, 4, true)
  wav.setUint16(34, 16, true)
  write(36, 'data')
  wav.setUint32(40, bytes, true)
  const channels = [audio.getChannelData(0), audio.getChannelData(1)]
  let peak = 0
  let sumSquares = 0
  let activeSamples = 0
  for (const channel of channels) {
    for (const value of channel) {
      const magnitude = Math.abs(value)
      peak = Math.max(peak, magnitude)
      if (magnitude < 0.005) continue
      sumSquares += value * value
      activeSamples++
    }
  }
  if (!activeSamples) throw new Error('El audio quedó en silencio. Prueba con otra voz o guion.')
  const rms = Math.sqrt(sumSquares / activeSamples)
  const gain = Math.min(targetRms / rms, 0.89 / peak, 6)
  for (let i = 0; i < audio.length; i++) {
    wav.setInt16(44 + i * 4, Math.round(channels[0][i] * gain * 32767), true)
    wav.setInt16(46 + i * 4, Math.round(channels[1][i] * gain * 32767), true)
  }
  return new Blob([wav.buffer], { type: 'audio/wav' })
}
