import { listAudio, deleteAudio } from './audio-library.js'

const result = document.getElementById('saved-audio')
const status = document.getElementById('library-status')
let urls = []

async function render() {
  try {
    const entries = await listAudio()
    urls.forEach(URL.revokeObjectURL)
    urls = []
    result.replaceChildren()
    status.textContent = entries.length ? '' : 'Todavía no has guardado audios.'
    for (const entry of entries.sort((a, b) => b.date - a.date)) {
      const card = document.createElement('section')
      card.className = 'hero'
      card.innerHTML = '<h2></h2><p></p><audio controls preload="none"></audio><div class="upload"><a class="primary">Descargar WAV</a><button type="button">Borrar</button></div>'
      card.querySelector('h2').textContent = entry.name
      card.querySelector('p').textContent = [entry.type, entry.style, new Date(entry.date).toLocaleString('es-PE')].filter(Boolean).join(' · ')
      const url = URL.createObjectURL(entry.blob)
      urls.push(url)
      const player = card.querySelector('audio')
      player.src = url
      player.setAttribute('aria-label', 'Escuchar ' + entry.name)
      const link = card.querySelector('a')
      link.href = url
      link.download = entry.name + '.wav'
      const remove = card.querySelector('button')
      remove.setAttribute('aria-label', 'Borrar ' + entry.name)
      remove.onclick = async () => {
        if (!confirm('¿Borrar "' + entry.name + '" de Mis audios?')) return
        remove.disabled = true
        try {
          await deleteAudio(entry.id)
          card.remove()
          URL.revokeObjectURL(url)
          urls = urls.filter(saved => saved !== url)
          if (!result.childElementCount) status.textContent = 'Todavía no has guardado audios.'
        } catch {
          status.textContent = 'No se pudo borrar el audio.'
          remove.disabled = false
        }
      }
      if (entry.lyrics) {
        const details = document.createElement('details')
        const summary = document.createElement('summary')
        summary.textContent = 'Ver letra'
        const sheet = document.createElement('p')
        sheet.style.whiteSpace = 'pre-wrap'
        sheet.textContent = entry.lyrics
        details.append(summary, sheet)
        card.append(details)
      }
      result.append(card)
    }
  } catch {
    status.textContent = 'Este navegador no pudo abrir el almacenamiento local.'
  }
}

render()
