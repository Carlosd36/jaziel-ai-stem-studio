import { AutoTokenizer, env, MusicgenForConditionalGeneration, RawAudio } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1'

const id = 'Xenova/musicgen-small'
const report = status => postMessage({ status })
env.allowLocalModels = false
env.backends.onnx.wasm.numThreads = 1
let model, tokenizer

self.onmessage = async ({ data: { prompt, seconds } }) => {
  try {
    if (!model) {
      report('Descargando MusicGen. La primera vez se descargan varios cientos de MB…')
      tokenizer = await AutoTokenizer.from_pretrained(id)
      model = await MusicgenForConditionalGeneration.from_pretrained(id, {
        device: 'wasm',
        dtype: { text_encoder: 'q8', decoder_model_merged: 'q8', encodec_decode: 'fp32' }
      })
    }
    const rate = model.config.audio_encoder.sampling_rate
    const target = Math.round(seconds * rate)
    const samples = new Float32Array(target)
    const overlap = Math.round(rate * 0.65)
    const sections = Math.ceil(seconds / 14)
    let written = 0
    for (let index = 0; written < target; index++) {
      const fade = written ? Math.min(overlap, written) : 0
      const requested = Math.min(15, (target - written + fade) / rate)
      const role = index === 0 ? 'intro' : target - written <= 15 * rate - fade ? 'ending' : index % 3 === 1 ? 'main groove' : 'variation'
      report('Componiendo sección ' + (index + 1) + ' · ' + Math.floor(written / rate) + ' de ' + seconds + ' s')
      const description = sections === 1 ? prompt : prompt + ', instrumental ' + role + ', maintain tempo and instrumentation'
      const output = await model.generate({
        ...tokenizer(description),
        max_new_tokens: Math.ceil(requested * 50) + 8,
        do_sample: true,
        guidance_scale: 3
      })
      const piece = output.data
      output.dispose?.()
      const count = Math.min(piece.length, target - written + fade)
      if (count <= fade) throw new Error('El modelo devolvió una sección demasiado corta.')
      for (let i = 0; i < fade; i++) {
        const t = (i + 1) / (fade + 1)
        const at = written - fade + i
        samples[at] = samples[at] * (1 - t) + piece[i] * t
      }
      samples.set(piece.subarray(fade, count), written)
      written += count - fade
    }
    const endFade = Math.min(target, Math.round(rate * 0.2))
    for (let i = 0; i < endFade; i++) samples[target - 1 - i] *= i / endFade
    postMessage({ wav: new RawAudio(samples, rate).toBlob() })
  } catch (error) {
    postMessage({ error: error.message })
  }
}
