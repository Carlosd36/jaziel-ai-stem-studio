# JAZIEL AI STEM STUDIO

Separa. Mezcla. Crea.

Sitio estático para GitHub Pages desde la raíz del repositorio. Para una prueba local, sirve la carpeta por HTTP (por ejemplo, `python3 -m http.server`). El motor usa Hybrid Transformer Demucs htdemucs de cuatro fuentes, convertido a ONNX por timcsy con su biblioteca demucs-web (MIT), ONNX Runtime Web 1.21.0 y WebGPU o WASM en un worker. Los archivos de audio se decodifican y procesan en el navegador. La primera ejecución descarga un modelo de aproximadamente 181 MB desde el CDN público de Hugging Face y el runtime desde jsDelivr. No requiere cuenta de Hugging Face, servidor de inferencia ni API de pago.

El instrumental suma batería, bajo y otros instrumentos. Arranca silenciado para evitar duplicar esas fuentes al escuchar la mezcla completa. Activa Solo en Instrumental para escucharlo sin voz. Las descargas por pista tienen el audio separado y las descargas de mezcla reflejan volumen, Solo y Mute. WAV estéreo a 44,1 kHz y 16 bits, con reducción del nivel si se excede la escala completa.

La primera versión admite audio mono o estéreo que el navegador pueda decodificar, hasta 5 minutos y 80 MB. WASM funciona con un hilo. La latencia y el límite efectivo de memoria dependen del dispositivo, especialmente en móviles. Mantén abierta la pestaña hasta que termine el procesamiento.

## Blogger

Blogger_JAZIEL.xml apunta al estudio publicado en GitHub Pages. Guarda la plantilla activa del blog antes de reemplazarla. El XML ofrece también un enlace directo para usar el estudio fuera del iframe.

Modelo y formato: https://github.com/timcsy/demucs-web/tree/617385fbf5883b04a2e6f474be63ed4d93f4e44c
