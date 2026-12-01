# JAZIEL AI STEM STUDIO

Separa. Mezcla. Crea.

Sitio estático para GitHub Pages desde la raíz del repositorio. Para una prueba local, sirve la carpeta por HTTP (por ejemplo, `python3 -m http.server`). El motor usa Hybrid Transformer Demucs htdemucs de cuatro fuentes, convertido a ONNX por StemSplit, con ONNX Runtime Web 1.22.0 y WASM en un worker. Los archivos de audio se decodifican y procesan en el navegador. La primera ejecución descarga un modelo de aproximadamente 166 MB desde el CDN público de Hugging Face y el runtime desde jsDelivr. No requiere cuenta de Hugging Face, servidor de inferencia ni API de pago.

El instrumental suma batería, bajo y otros instrumentos. Arranca silenciado para evitar duplicar esas fuentes al escuchar la mezcla completa. Activa Solo en Instrumental para escucharlo sin voz. Las descargas por pista tienen el audio separado y las descargas de mezcla reflejan volumen, Solo y Mute. WAV estéreo a 44,1 kHz y 16 bits, con reducción del nivel si se excede la escala completa.

La primera versión admite audio mono o estéreo que el navegador pueda decodificar, hasta 5 minutos y 80 MB. WASM funciona con un hilo. La latencia y el límite efectivo de memoria dependen del dispositivo, especialmente en móviles. Mantén abierta la pestaña hasta que termine el procesamiento.

## Blogger

Tras comprobar la URL pública de Pages, sustituye las dos referencias de GITHUB-OWNER en Blogger_JAZIEL.xml por la URL publicada. Guarda la plantilla activa del blog antes de reemplazarla. El XML ofrece también un enlace directo para usar el estudio fuera del iframe.

Modelo y formato: https://stemsplit.github.io/demucs-onnx/browser/
