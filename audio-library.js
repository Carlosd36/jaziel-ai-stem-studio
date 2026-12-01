const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('jaziel-audio', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('audio', { keyPath: 'id' })
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
database.catch(() => {})

async function run(mode, operation) {
  const db = await database
  return new Promise((resolve, reject) => {
    const tx = db.transaction('audio', mode)
    const request = operation(tx.objectStore('audio'))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error ?? request.error)
    tx.onerror = () => reject(tx.error ?? request.error)
  })
}

export function saveAudio(blob, name, type, { lyrics = '', style = '' } = {}) {
  return run('readwrite', store => store.add({ id: crypto.randomUUID(), blob, name, type, lyrics, style, date: Date.now() }))
}
export function listAudio() {
  return run('readonly', store => store.getAll())
}
export function deleteAudio(id) {
  return run('readwrite', store => store.delete(id))
}

export function bindSave(button, status, getAudio) {
  button.addEventListener('click', async () => {
    const audio = getAudio()
    if (!audio) return
    button.disabled = true
    try {
      await saveAudio(audio.blob, audio.name, audio.type, audio)
      status.textContent = 'Guardado en Mis audios.'
    } catch {
      status.textContent = 'No se pudo guardar. Descarga el WAV o libera espacio en el navegador.'
    } finally {
      button.disabled = false
    }
  })
}
