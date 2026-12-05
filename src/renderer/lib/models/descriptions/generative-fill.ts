/** Localized description for the optional FLUX.2 Klein model. */
import type { ModelDescMap } from "./index";

export const GENERATIVE_FILL_DESCS: ModelDescMap = {
  flux_2_klein_4b: {
    en: `FLUX.2 Klein 4B (ONNX int4) creates new image content from a text prompt. It is an optional model; other Lumina features work without it.

• Download: about 5 GB.
• Minimum: GPU with 4 GB VRAM and 8 GB system RAM. Generation may be slower on hardware near these limits.
• To use: make a selection with Rectangle, Lasso, or Pen, choose Generative Fill in the selection bar, then describe what should appear. FLUX generates a rectangular crop around the selection; Lumina applies the result only to the selected shape.
• For better results, describe the intended subject and appearance, and mention what should remain consistent with the surrounding image.
• Source: huggingface.co/moonbox-dev/FLUX.2-klein-4B-ONNX (Apache-2.0).`,
    es: `FLUX.2 Klein 4B (ONNX int4) crea contenido nuevo en la imagen a partir de una instrucción de texto. Es un modelo opcional; las demás funciones de Lumina funcionan sin él.

• Descarga: aproximadamente 5 GB.
• Mínimo: GPU con 4 GB de VRAM y 8 GB de RAM del sistema. La generación puede ser más lenta con equipos que estén cerca de estos mínimos.
• Uso: crea una selección con Rectángulo, Lazo o Pluma, elige Relleno generativo en la barra de selección y describe qué debe aparecer. FLUX genera un recorte rectangular alrededor de la selección; Lumina aplica el resultado solo a la forma seleccionada.
• Para obtener mejores resultados, describe el sujeto y su aspecto, e indica qué debe mantenerse coherente con el resto de la imagen.
• Fuente: huggingface.co/moonbox-dev/FLUX.2-klein-4B-ONNX (Apache-2.0).`,
    id: `FLUX.2 Klein 4B (ONNX int4) membuat konten gambar baru berdasarkan prompt teks. Model ini opsional; fitur Lumina lainnya tetap berfungsi tanpa model ini.

• Unduhan: sekitar 5 GB.
• Minimum: GPU dengan VRAM 4 GB dan RAM sistem 8 GB. Proses generasi dapat lebih lambat pada perangkat yang mendekati batas minimum ini.
• Cara menggunakan: buat seleksi dengan Rectangle, Lasso, atau Pen, pilih Isi Generatif pada bilah seleksi, lalu jelaskan konten yang diinginkan. FLUX menghasilkan crop persegi panjang di sekitar seleksi; Lumina hanya menerapkan hasilnya pada bentuk yang dipilih.
• Untuk hasil yang lebih baik, jelaskan objek dan tampilannya, serta sebutkan bagian yang perlu tetap selaras dengan gambar di sekitarnya.
• Sumber: huggingface.co/moonbox-dev/FLUX.2-klein-4B-ONNX (Apache-2.0).`,
  },
};
