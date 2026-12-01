const element = id => document.getElementById(id)
const form = element('spot')
const status = element('spot-status')
const script = element('script')
const generate = element('generate')
let worker, outputURL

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
  generate.disabled = true
  element('result').hidden = true
  status.textContent = 'Preparando el audio…'
  try {
    if (music?.size > 30 * 1024 * 1024) throw new Error('El fondo musical debe pesar hasta 30 MB.')
    const { samples, rate } = await narrate({ script: text, voice: element('voice').value, speed: Number(element('speed').value) })
    if (!rate || !samples.length) throw new Error('El motor no devolvió audio.')
    status.textContent = 'Mezclando el spot…'
    const result = await mix(samples, rate, music, musicVolume)
    if (outputURL) URL.revokeObjectURL(outputURL)
    outputURL = URL.createObjectURL(encodeWav(result))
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

async function mix(samples, rate, music, volume) {
  const duration = samples.length / rate
  const sampleRate = 44100
  const lead = music ? 0.5 : 0.1
  const tail = music ? 0.8 : 0.15
  const offline = new OfflineAudioContext(2, Math.ceil((duration + lead + tail) * sampleRate), sampleRate)
  const voice = offline.createBufferSource()
  voice.buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate: rate })
  voice.buffer.copyToChannel(samples, 0)
  voice.connect(offline.destination)
  voice.start(lead)
  if (music) {
    const background = offline.createBufferSource()
    background.buffer = await offline.decodeAudioData(await music.arrayBuffer())
    background.loop = true
    const gain = offline.createGain()
    gain.gain.setValueAtTime(0, 0)
    gain.gain.linearRampToValueAtTime(volume, lead)
    gain.gain.setValueAtTime(volume, lead + duration)
    gain.gain.linearRampToValueAtTime(0, lead + duration + tail)
    background.connect(gain).connect(offline.destination)
    background.start()
  }
  return offline.startRendering()
}

function encodeWav(audio) {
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
  let peak = 1
  for (const channel of channels) for (const value of channel) peak = Math.max(peak, Math.abs(value))
  for (let i = 0; i < audio.length; i++) {
    wav.setInt16(44 + i * 4, Math.round(channels[0][i] / peak * 32767), true)
    wav.setInt16(46 + i * 4, Math.round(channels[1][i] / peak * 32767), true)
  }
  return new Blob([wav.buffer], { type: 'audio/wav' })
}
