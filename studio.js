import { saveAudio } from './audio-library.js'

const get = id => document.getElementById(id)
const audio = get('audio')
const separate = get('separate')
const cancel = get('cancel')
const play = get('play')
const seek = get('seek')
const status = get('status')
const progress = get('progress')
const sampleRate = 44100
const trackNames = ['Batería', 'Bajo', 'Otros instrumentos', 'Voz', 'Instrumental']
const colors = ['#c5a4ff', '#ff94d3', '#90a7ff', '#65ecff', '#91efc8']
let context, worker, selected, startTime, animation, job, master
let tracks = []
let sources = []
let position = 0
let duration = 0
let playing = false
let filename = 'jaziel'

function finishJob(message) {
  job = null
  separate.disabled = !selected
  audio.disabled = false
  cancel.hidden = true
  progress.hidden = true
  status.textContent = message
}

audio.onchange = () => {
  selected = audio.files[0]
  separate.disabled = !selected
  get('file-info').textContent = selected?.name ?? 'Elige un archivo de audio.'
}

cancel.onclick = () => {
  worker?.terminate()
  worker = null
  finishJob('Separación cancelada.')
}

separate.onclick = async () => {
  const file = selected
  if (!file || job) return
  const currentJob = Symbol()
  job = currentJob
  separate.disabled = audio.disabled = true
  cancel.hidden = false
  progress.hidden = false
  progress.removeAttribute('value')
  status.textContent = 'Decodificando audio…'
  try {
    if (file.size > 80 * 1024 * 1024) throw new Error('El archivo supera 80 MB.')
    const decoder = new OfflineAudioContext(2, 1, sampleRate)
    const decoded = await decoder.decodeAudioData(await file.arrayBuffer())
    if (job !== currentJob) return
    if (decoded.duration > 300) throw new Error('Elige un audio de hasta 5 minutos.')
    if (decoded.numberOfChannels > 2) throw new Error('Elige un archivo mono o estéreo.')
    const left = decoded.getChannelData(0).slice()
    const right = decoded.getChannelData(decoded.numberOfChannels - 1).slice()
    if (!worker) worker = new Worker(new URL('./engine-demucs-web.js', import.meta.url), { type: 'module' })
    worker.onerror = () => {
      worker.terminate()
      worker = null
      finishJob('No se pudo cargar el motor de IA. Comprueba tu conexión y vuelve a intentar.')
    }
    worker.onmessage = ({ data }) => {
      if (job !== currentJob) return
      if (data.error) {
        finishJob('Demucs no pudo completar la separación. Detalle: ' + data.error)
        return
      }
      if (data.output) {
        try {
          showTracks(data.output, file.name)
          finishJob('Separación completa. Ya puedes escuchar, mezclar y descargar las pistas.')
        } catch (error) {
          finishJob('No se pudieron abrir las pistas: ' + error.message)
        }
        return
      }
      status.textContent = data.status
      if (typeof data.progress === 'number') progress.value = data.progress
    }
    worker.postMessage({ left, right }, [left.buffer, right.buffer])
  } catch (error) {
    if (job === currentJob) finishJob('No se pudo procesar el audio: ' + error.message)
  }
}

function makeBuffer(left, right) {
  const buffer = new AudioBuffer({ length: left.length, numberOfChannels: 2, sampleRate })
  buffer.copyToChannel(left, 0)
  buffer.copyToChannel(right, 1)
  return buffer
}

function showTracks(channels, name) {
  pause(0)
  get('tracks').replaceChildren()
  get('channels').replaceChildren()
  tracks = []
  filename = name.replace(/\.[^.]+$/, '')
  const instrumental = [0, 1].map(channel => {
    const result = channels[channel].slice()
    for (let i = 0; i < result.length; i++) result[i] += channels[channel + 2][i] + channels[channel + 4][i]
    return result
  })
  for (let i = 0; i < trackNames.length; i++) {
    const pair = i === 4 ? instrumental : channels.slice(2 * i, 2 * i + 2)
    tracks.push({ name: trackNames[i], color: colors[i], buffer: makeBuffer(...pair), volume: 1, mute: i === 4, solo: false })
  }
  for (const track of tracks) renderTrack(track)
  duration = tracks[0].buffer.duration
  seek.max = duration
  get('ruler').replaceChildren(...Array.from({ length: 5 }, (_, tick) => {
    const mark = document.createElement('span')
    mark.textContent = formatTime(duration * tick / 4)
    return mark
  }))
  get('timeline').hidden = get('console').hidden = false
  for (const control of [play, get('stop'), seek, get('export')]) control.disabled = false
  get('empty').hidden = true
  updateTransport()
}

function renderTrack(track) {
  const row = document.createElement('div')
  row.className = 'track'
  row.style.setProperty('--track-color', track.color)
  row.innerHTML = '<strong></strong><canvas width="900" height="80"></canvas>'
  row.querySelector('strong').textContent = track.name
  const canvas = row.querySelector('canvas')
  const strip = document.createElement('article')
  strip.className = 'channel'
  strip.style.setProperty('--track-color', track.color)
  strip.innerHTML = '<h3></h3><div class="fader"><input type="range" min="0" max="1" step=".01" value="1"><meter min="0" max="1" value="0"></meter></div><output>0 dB</output><div class="track-actions"><button>Solo</button><button>Mute</button></div><button class="wav">WAV</button>'
  strip.querySelector('h3').textContent = track.name
  const volume = strip.querySelector('input')
  const level = strip.querySelector('output')
  track.meter = strip.querySelector('meter')
  track.meter.setAttribute('aria-label', 'Nivel de señal · ' + track.name)
  const [solo, mute, download] = strip.querySelectorAll('button')
  for (const [element, label] of [[volume, 'Volumen'], [solo, 'Solo'], [mute, 'Silenciar'], [download, 'Descargar WAV'], [canvas, 'Forma de onda']]) {
    element.setAttribute('aria-label', label + ' · ' + track.name)
  }
  solo.setAttribute('aria-pressed', 'false')
  mute.setAttribute('aria-pressed', String(track.mute))
  solo.onclick = () => {
    track.solo = !track.solo
    solo.setAttribute('aria-pressed', String(track.solo))
    if (track.solo) {
      track.mute = false
      mute.setAttribute('aria-pressed', 'false')
    }
    updateGains()
  }
  mute.onclick = () => {
    track.mute = !track.mute
    mute.setAttribute('aria-pressed', String(track.mute))
    updateGains()
  }
  volume.oninput = () => {
    track.volume = Number(volume.value)
    level.value = track.volume ? Math.round(20 * Math.log10(track.volume)) + ' dB' : '−∞ dB'
    updateGains()
  }
  canvas.onclick = event => seekTo(event.offsetX / canvas.clientWidth * duration)
  download.onclick = () => saveWav(track.buffer, track.name)
  drawWave(canvas, track)
  get('tracks').append(row)
  get('channels').append(strip)
}

function drawWave(canvas, track) {
  const graphics = canvas.getContext('2d')
  const left = track.buffer.getChannelData(0)
  const right = track.buffer.getChannelData(1)
  const center = canvas.height / 2
  graphics.fillStyle = track.color
  for (let x = 0; x < canvas.width; x++) {
    const start = Math.floor(x * left.length / canvas.width)
    const end = Math.min(left.length, Math.max(start + 1, Math.floor((x + 1) * left.length / canvas.width)))
    let low = 0
    let high = 0
    for (let i = start; i < end; i++) {
      low = Math.min(low, left[i], right[i])
      high = Math.max(high, left[i], right[i])
    }
    graphics.fillRect(x, center - Math.min(1, high) * center, 1, Math.max(1, (Math.min(1, high) - Math.max(-1, low)) * center))
  }
}

function gains() {
  const solo = tracks.some(track => track.solo && !track.mute)
  return tracks.map(track => track.mute || (solo && !track.solo) ? 0 : track.volume)
}

function updateGains() {
  gains().forEach((gain, index) => sources[index]?.gain.gain.setTargetAtTime(gain, context.currentTime, 0.008))
}

function time() {
  return playing ? Math.max(0, Math.min(duration, context.currentTime - startTime)) : position
}

function formatTime(seconds) {
  const whole = Math.floor(seconds)
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0')
}

function updateTransport() {
  const current = time()
  seek.value = current
  get('timeline').style.setProperty('--position', duration ? (current / duration * 100) + '%' : '0%')
  for (const [index, track] of tracks.entries()) {
    const active = sources[index]
    let peak = 0
    if (playing && active) {
      active.analyser.getFloatTimeDomainData(active.samples)
      for (const sample of active.samples) peak = Math.max(peak, Math.abs(sample))
    }
    track.meter.value = Math.min(1, peak)
  }
  get('clock').value = formatTime(current) + ' / ' + formatTime(duration)
  if (playing && current >= duration) pause(0)
  else if (playing) animation = requestAnimationFrame(updateTransport)
}

function pause(nextPosition = time()) {
  for (const { source, gain, analyser } of sources) {
    source.stop()
    source.disconnect()
    gain.disconnect()
    analyser.disconnect()
  }
  sources = []
  cancelAnimationFrame(animation)
  playing = false
  position = nextPosition
  play.textContent = 'Reproducir'
  updateTransport()
}

function start() {
  const offset = position >= duration ? 0 : position
  const when = context.currentTime + 0.035
  const settings = gains()
  sources = tracks.map((track, index) => {
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = track.buffer
    gain.gain.value = settings[index]
    const analyser = context.createAnalyser()
    analyser.fftSize = 256
    source.connect(gain).connect(analyser).connect(master)
    source.start(when, offset)
    return { source, gain, analyser, samples: new Float32Array(analyser.fftSize) }
  })
  startTime = when - offset
  playing = true
  play.textContent = 'Pausar'
  animation = requestAnimationFrame(updateTransport)
}

play.onclick = async () => {
  if (playing) {
    pause()
    return
  }
  try {
    if (!context) {
      context = new AudioContext()
      master = context.createGain()
      master.connect(context.destination)
    }
    await context.resume()
    if (!playing && tracks.length) start()
  } catch (error) {
    status.textContent = 'No se pudo reproducir: ' + error.message
  }
}
get('stop').onclick = () => pause(0)
function seekTo(nextPosition) {
  const resume = playing
  pause(Math.min(duration, Math.max(0, nextPosition)))
  if (resume) start()
}
seek.oninput = () => seekTo(Number(seek.value))

get('export').onclick = async () => {
  const button = get('export')
  button.disabled = true
  const name = filename
  try {
    const offline = new OfflineAudioContext(2, tracks[0].buffer.length, sampleRate)
    const settings = gains()
    tracks.forEach((track, index) => {
      if (!settings[index]) return
      const source = offline.createBufferSource()
      const gain = offline.createGain()
      source.buffer = track.buffer
      gain.gain.value = settings[index]
      source.connect(gain).connect(offline.destination)
      source.start()
    })
    saveWav(await offline.startRendering(), 'Mezcla', name)
  } catch (error) {
    status.textContent = 'No se pudo exportar: ' + error.message
  } finally {
    button.disabled = false
  }
}

function saveWav(audioBuffer, title, base = filename) {
  const size = audioBuffer.length * 4
  const wav = new DataView(new ArrayBuffer(size + 44))
  const ascii = (offset, string) => [...string].forEach((character, i) => wav.setUint8(offset + i, character.charCodeAt(0)))
  ascii(0, 'RIFF')
  wav.setUint32(4, size + 36, true)
  ascii(8, 'WAVEfmt ')
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true)
  wav.setUint16(22, 2, true)
  wav.setUint32(24, sampleRate, true)
  wav.setUint32(28, sampleRate * 4, true)
  wav.setUint16(32, 4, true)
  wav.setUint16(34, 16, true)
  ascii(36, 'data')
  wav.setUint32(40, size, true)
  const channels = [audioBuffer.getChannelData(0), audioBuffer.getChannelData(1)]
  let peak = 1
  for (const channel of channels) for (const sample of channel) peak = Math.max(peak, Math.abs(sample))
  for (let i = 0; i < audioBuffer.length; i++) {
    for (let channel = 0; channel < 2; channel++) {
      wav.setInt16(44 + 4 * i + 2 * channel, Math.round(channels[channel][i] / peak * 32767), true)
    }
  }
  const blob = new Blob([wav.buffer], { type: 'audio/wav' })
  const url = URL.createObjectURL(blob)
  const name = base + ' - ' + title
  const saveStatus = document.getElementById('studio-save-status')
  saveAudio(blob, name, 'Pista o mezcla').then(() => {
    saveStatus.textContent = 'Descarga también guardada en Mis audios.'
  }, () => {
    saveStatus.textContent = 'La descarga sigue disponible. No se pudo guardar en Mis audios.'
  })
  const link = document.createElement('a')
  link.href = url
  link.download = base + ' - ' + title + '.wav'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
