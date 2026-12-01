import { bindSave } from './audio-library.js?v=peru-1'

const get = id => document.getElementById(id)
const status = get('music-status')
const create = get('create-music')
const stop = get('stop-music')
const styles = {
  chicha: 'Peruvian chicha, psychedelic cumbia and Andean melodies, electric guitar with tremolo, electric bass, güiro and congas',
  salsa: 'Peruvian salsa, syncopated piano montuno, salsa brass, congas, timbales and bass tumbao',
  cumbia: 'Peruvian cumbia, danceable electric guitar, keyboards, güiro, congas and melodic bass',
  marinera: 'Peruvian marinera norteña, lively folkloric dance, brass, snare drum, cymbals and a crisp acoustic rhythmic accent',
  huayno: 'Peruvian Andean huayno, lilting rhythm, charango, quena, acoustic guitar and bombo'
}
let worker
let url, savedMusic
bindSave(get('library-music'), status, () => savedMusic && { ...savedMusic, lyrics: get('lyrics').value.trim() })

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
  if (create.disabled) return
  const style = get('style')
  const styleName = style.value ? style.selectedOptions[0].textContent : ''
  const prompt = [styles[style.value], get('prompt').value.trim()].filter(Boolean).join(', ')
  const name = get('song-title').value.trim() || styleName || 'Música IA'
  if (!prompt) {
    status.textContent = 'Elige un estilo o describe el instrumental.'
    get('prompt').focus()
    return
  }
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
        savedMusic = { blob: data.wav, name, type: 'Música con IA', style: styleName }
        get('save-music').download = name + '.wav'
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
