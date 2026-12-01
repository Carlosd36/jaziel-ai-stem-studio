const element = id => document.getElementById(id)
const form = element('spot')
const status = element('spot-status')
const script = element('script')
const generate = element('generate')
let worker, outputURL
const profiles = {
  radio: { low: 85, high: 13500, presence: 2.5, ratio: 3.5, rms: 0.15 },
  perifoneo: { low: 155, high: 6500, presence: 4, ratio: 4.5, rms: 0.17 },
  natural: { low: 65, high: 15000, presence: 0, ratio: 2, rms: 0.12 }
}

const effectIds = ['bass', 'mid', 'treble', 'echo', 'echo-time', 'reverb', 'drive']
const effectControls = effectIds.map(element)
for (const control of effectControls) {
  control.oninput = () => { element(control.id + '-value').value = control.value }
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
  const text = script.value.trim()
  if (!text) {
    script.focus()
    return
  }
  const music = element('music').files[0]
  const musicVolume = Number(element('music-volume').value) / 100
  const profile = profiles[element('finish').value]
  const effects = Object.fromEntries(effectControls.map(control => [control.id, Number(control.value)]))
  generate.disabled = true
  element('result').hidden = true
  status.textContent = 'Preparando el audio…'
  try {
    if (music?.size > 30 * 1024 * 1024) throw new Error('El fondo musical debe pesar hasta 30 MB.')
    const { samples, rate } = await narrate({ script: text, voice: element('voice').value, speed: Number(element('speed').value) })
    if (!rate || !samples.length) throw new Error('El motor no devolvió audio.')
    status.textContent = 'Mezclando el spot…'
    const result = await mix(samples, rate, music, musicVolume, profile, effects)
    if (outputURL) URL.revokeObjectURL(outputURL)
    outputURL = URL.createObjectURL(encodeWav(result, profile.rms))
    element('player').src = outputURL
    element('download').href = outputURL
    element('result').hidden = false
    status.textContent = 'Spot listo · ' + Math.round(result.duration) + ' s'
  } catch (error) {
    status.textContent = 'No se pudo generar el spot. ' + error.message
  } finally {
    generate.disabled = false
  }
}

function voiceEffects(context, input, settings) {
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
  signal.connect(context.destination)
  if (settings.echo) {
    for (let repeat = 1; repeat <= 3; repeat++) {
      const delay = context.createDelay(2)
      delay.delayTime.value = settings['echo-time'] / 1000 * repeat
      const level = context.createGain()
      level.gain.value = settings.echo / 100 * 0.45 ** (repeat - 1)
      signal.connect(delay).connect(level).connect(context.destination)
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
    signal.connect(room).connect(wet).connect(context.destination)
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
