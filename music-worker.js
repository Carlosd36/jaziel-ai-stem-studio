import { AutoTokenizer, env, MusicgenForConditionalGeneration, RawAudio } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1'

const id = 'Xenova/musicgen-small'
const report = status => postMessage({ status })
env.allowLocalModels = false
env.backends.onnx.wasm.numThreads = 1
let model, tokenizer

self.onmessage = async ({ data: { prompt, tokens } }) => {
  try {
    if (!model) {
      report('Descargando MusicGen. La primera vez se descargan varios cientos de MB…')
      tokenizer = await AutoTokenizer.from_pretrained(id)
      model = await MusicgenForConditionalGeneration.from_pretrained(id, {
        device: 'wasm',
        dtype: { text_encoder: 'q8', decoder_model_merged: 'q8', encodec_decode: 'fp32' }
      })
    }
    report('Componiendo la música. Mantén esta pestaña abierta…')
    const output = await model.generate({
      ...tokenizer(prompt),
      max_new_tokens: tokens,
      do_sample: true,
      guidance_scale: 3
    })
    const audio = new RawAudio(output.data, model.config.audio_encoder.sampling_rate)
    postMessage({ wav: audio.toBlob() })
  } catch (error) {
    postMessage({ error: error.message })
  }
}
