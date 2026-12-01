import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/ort.all.mjs'
import { DemucsProcessor } from './processor.js'
import { CONSTANTS } from './constants.js'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/'

let stage = 'descarga'
const processor = new DemucsProcessor({
  ort,
  onProgress: ({ progress }) => postMessage({ status: 'Separando con Demucs…', progress })
})

async function load() {
  postMessage({ status: 'Descargando Demucs ONNX (181 MB)…' })
  const response = await fetch(CONSTANTS.DEFAULT_MODEL_URL)
  if (!response.ok) throw new Error('HTTP ' + response.status)
  const model = await response.arrayBuffer()
  if (model.byteLength < 170_000_000) throw new Error('El archivo del modelo llegó incompleto.')
  stage = 'inicialización'
  postMessage({ status: 'Inicializando Demucs ONNX…' })
  await processor.loadModel(model)
}

self.onmessage = async ({ data }) => {
  try {
    if (!processor.session) {
      stage = 'descarga'
      await load()
    }
    stage = 'inferencia'
    postMessage({ status: 'Separando con Demucs…', progress: 0 })
    const results = await processor.separate(data.left, data.right)
    const output = CONSTANTS.TRACKS.flatMap(name => [results[name].left, results[name].right])
    postMessage({ output }, output.map(channel => channel.buffer))
  } catch (error) {
    postMessage({ error: stage + ': ' + error.message })
  }
}
