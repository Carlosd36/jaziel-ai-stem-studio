import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.3/dist/ort.min.mjs'

const model = 'https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx'
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.3/dist/'
ort.env.wasm.numThreads = 1
const segment = 343980
const overlap = Math.floor(segment / 4)
const stride = segment - overlap
let session

async function separate(left, right) {
  if (!session) {
    postMessage({ status: 'Descargando e inicializando Demucs ONNX (≈166 MB)…' })
    session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "basic" })
  }
  const length = left.length
  const output = Array.from({ length: 8 }, () => new Float32Array(length))
  const weights = new Float32Array(length)
  const input = new Float32Array(segment * 2)
  const chunks = 1 + Math.ceil(Math.max(0, length - segment) / stride)

  for (let chunk = 0; chunk < chunks; chunk++) {
    postMessage({ status: 'Separando con Demucs…', progress: chunk / chunks })
    const start = chunk * stride
    const end = Math.min(start + segment, length)
    const count = end - start
    input.fill(0)
    input.set(left.subarray(start, end))
    input.set(right.subarray(start, end), segment)
    const tensor = new ort.Tensor('float32', input, [1, 2, segment])
    const { stems } = await session.run({ mix: tensor })
    try {
      if (!stems || stems.data.length !== segment * 8) throw new Error('El modelo devolvió una forma de salida inesperada.')
      const data = stems.data
      for (let i = 0; i < count; i++) {
        const fadeIn = chunk > 0 ? (i + 1) / (overlap + 1) : 1
        const fadeOut = chunk < chunks - 1 ? (segment - i) / (overlap + 1) : 1
        const weight = Math.min(1, fadeIn, fadeOut)
        weights[start + i] += weight
        for (let channel = 0; channel < 8; channel++) {
          output[channel][start + i] += data[channel * segment + i] * weight
        }
      }
    } finally {
      stems?.dispose()
      tensor.dispose()
    }
  }
  for (const channel of output) {
    for (let i = 0; i < length; i++) channel[i] /= weights[i]
  }
  postMessage({ output }, output.map(channel => channel.buffer))
}

onmessage = async ({ data }) => {
  try {
    await separate(data.left, data.right)
  } catch (error) {
    postMessage({ error: error.message })
  }
}
