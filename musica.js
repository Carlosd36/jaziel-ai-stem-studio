import { bindSave } from './audio-library.js'

const get = id => document.getElementById(id)
const status = get('music-status')
const create = get('create-music')
const stop = get('stop-music')
let worker
let url, savedMusic
bindSave(get('library-music'), status, () => savedMusic)

function finish(message) {
  status.textContent = message
  create.disabled = false
  stop.hidden = true
}

stop.onclick = () => {
  worker?.terminate()
  worker = null
  finish('Generación cancelada.')
}

get('music-form').onsubmit = event => {
  event.preventDefault()
  const prompt = get('prompt').value.trim()
  if (!prompt || create.disabled) return
  create.disabled = true
  stop.hidden = false
  get('result').hidden = true
  status.textContent = 'Preparando MusicGen…'
  try {
    worker ??= new Worker('./music-worker.js?v=audios-1', { type: 'module' })
    worker.onmessage = ({ data }) => {
      if (data.error) {
        finish('No se pudo generar música. ' + data.error)
      } else if (data.wav) {
        savedMusic = { blob: data.wav, name: 'Música IA ' + new Date().toLocaleTimeString('es-PE').replaceAll(':', '-'), type: 'Música con IA' }
        if (url) URL.revokeObjectURL(url)
        url = URL.createObjectURL(data.wav)
        get('music-player').src = url
        get('save-music').href = url
        get('result').hidden = false
        finish('Instrumental listo.')
      } else status.textContent = data.status
    }
    worker.onerror = () => {
      worker.terminate()
      worker = null
      finish('No se pudo cargar MusicGen. Revisa tu conexión y vuelve a intentar.')
    }
    worker.postMessage({ prompt, seconds: Number(get('length').value) })
  } catch (error) {
    finish('No se pudo iniciar MusicGen. ' + error.message)
  }
}
