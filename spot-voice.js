import { env, pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1'

const model = 'onnx-community/Supertonic-TTS-2-ONNX'
env.allowLocalModels = false
env.backends.onnx.wasm.numThreads = 1
let synthesizer

self.onmessage = async ({ data: { script, voice, speed } }) => {
  try {
    if (!synthesizer) {
      postMessage({ status: 'Descargando el modelo de voz. La primera vez puede tardar…' })
      synthesizer = await pipeline('text-to-speech', model, { device: 'wasm', dtype: 'fp32' })
    }
    postMessage({ status: 'Generando la locución en español…' })
    const text = script.replace(/[<>]/g, '')
    const result = await synthesizer('<es>' + text + '</es>', {
      speaker_embeddings: 'https://huggingface.co/' + model + '/resolve/main/voices/' + voice + '.bin',
      num_inference_steps: 5,
      speed
    })
    const samples = Float32Array.from(result.audio)
    postMessage({ samples, rate: result.sampling_rate }, [samples.buffer])
  } catch (error) {
    postMessage({ error: error.message })
  }
}
