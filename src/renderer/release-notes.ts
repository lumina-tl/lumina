/** Developer notices & release advisories */

export type LocalizedText = string | Record<string, string>;

export interface DeveloperNoticeAction {
  label: LocalizedText;
  target: "models" | "settings";
}

export interface DeveloperNotice {
  id: string;
  version?: string;
  type: "warning" | "info" | "critical";
  badge?: LocalizedText;
  title: LocalizedText;
  message: LocalizedText;
  action?: DeveloperNoticeAction;
}

export function resolveLocalized(text: LocalizedText | undefined, lang: string): string {
  if (!text) return "";
  if (typeof text === "string") return text;
  return text[lang] || text.en || Object.values(text)[0] || "";
}

export const developerNotices: DeveloperNotice[] = [
  {
    id: "notice-external-base-runtime-v070",
    version: "0.7.0",
    type: "info",
    badge: {
      en: "Runtime Delivery",
      es: "Entrega del runtime",
      id: "Pengiriman Runtime",
    },
    title: {
      en: "One-Time Runtime Download for Versions Above 0.6.0",
      es: "Descarga única del runtime en versiones posteriores a 0.6.0",
      id: "Unduhan Runtime Sekali untuk Versi di Atas 0.6.0",
    },
    message: {
      en: "Starting with versions above 0.6.0, the Python environment and DirectML/CPU ONNX Runtime are no longer bundled inside the app installer. On first launch, Lumina will automatically download the base runtime once so future installers and differential updates stay small.\n\nIf you use the CUDA build and already installed the CUDA runtime earlier, it remains intact and does not need to be downloaded again.",
      es: "A partir de las versiones posteriores a 0.6.0, el entorno de Python y ONNX Runtime DirectML/CPU ya no se incluyen dentro del instalador. En el primer inicio, Lumina descargará el runtime base una sola vez para mantener los instaladores y actualizaciones diferenciales ligeros.\n\nSi usas la versión CUDA y ya instalaste el runtime CUDA antes, se conservará intacto y no tendrás que volver a descargarlo.",
      id: "Mulai versi di atas 0.6.0, environment Python dan ONNX Runtime DirectML/CPU tidak lagi dibundel di dalam installer aplikasi. Saat pertama kali dijalankan, Lumina akan mengunduh runtime dasar satu kali secara otomatis agar ukuran installer dan pembaruan diferensial tetap kecil.\n\nJika Anda menggunakan versi CUDA dan sudah memasang runtime CUDA sebelumnya, runtime CUDA tersebut tetap aman dan tidak perlu diunduh ulang.",
    },
  },
  {
    id: "notice-clean-system-rtdetr-v060",
    version: "0.6.0",
    type: "info",
    badge: {
      en: "Clean System",
      es: "Sistema de limpieza",
      id: "Sistem Pembersihan",
    },
    title: {
      en: "Clean System Currently Supports RT-DETR",
      es: "El nuevo sistema de limpieza solo funciona con RT-DETR",
      id: "Sistem Pembersihan Baru Saat Ini Mendukung RT-DETR",
    },
    message: {
      en: "The current clean system integration is supported only with the RT-DETR text and bubble detector. RF-DETR Seg uses a separate detection and mask flow and is not yet compatible with this clean system.",
      es: "La integración actual del nuevo sistema de limpieza solo funciona con el detector RT-DETR de texto y bocadillos. RF-DETR Seg utiliza otro flujo de detección y máscaras y todavía no es compatible con este sistema de limpieza.",
      id: "Integrasi sistem pembersihan saat ini hanya didukung oleh detector teks dan gelembung RT-DETR. RF-DETR Seg menggunakan alur deteksi dan mask yang terpisah dan belum kompatibel dengan sistem pembersihan ini.",
    },
  },
  {
    id: "notice-rfdetr-seg-fp16-v050",
    version: "0.5.0",
    type: "info",
    badge: {
      en: "Model Update",
      es: "Actualización de modelo",
      id: "Pembaruan Model",
    },
    title: {
      en: "Koharu Layout RF-DETR Seg Updated to FP16",
      es: "Koharu Layout RF-DETR Seg actualizado a FP16",
      id: "Koharu Layout RF-DETR Seg Diperbarui ke FP16",
    },
    message: {
      en: "Koharu Layout RF-DETR Seg has been upgraded to an optimized FP16 model (koharu-layout-rfdetr-seg-2xl-1152-fp16.onnx). This cuts VRAM usage by ~45% (down from ~6GB to ~3.2GB), keeps all tensor buffers inside dedicated GPU memory, and doubles inference speed.\n\nBecause the model file name changed, previously installed weights are no longer detected. Open Settings → Models and click Download on Koharu Layout RF-DETR Seg to install the new model.",
      es: "Koharu Layout RF-DETR Seg se actualizó a un modelo FP16 optimizado (koharu-layout-rfdetr-seg-2xl-1152-fp16.onnx). Reduce el uso de VRAM aproximadamente un 45 % (de ~6 GB a ~3,2 GB), mantiene los búferes de tensores en la memoria dedicada de la GPU y duplica la velocidad de inferencia.\n\nComo cambió el nombre del archivo, la aplicación ya no detectará los pesos instalados anteriormente. Abre Ajustes → Modelos y pulsa Descargar en Koharu Layout RF-DETR Seg para instalar el modelo nuevo.",
      id: "Koharu Layout RF-DETR Seg telah diperbarui ke format FP16 (koharu-layout-rfdetr-seg-2xl-1152-fp16.onnx). Pembaruan ini menghemat pemakaian VRAM ~45% (turun dari ~6GB ke ~3.2GB), mencegah alokasi memory luber ke RAM sistem, serta mempercepat proses deteksi hingga 2x lipat.\n\nKarena nama berkas model berubah, model versi lama tidak lagi terdeteksi. Silakan buka Settings → Models dan klik Unduh (Download) pada Koharu Layout RF-DETR Seg untuk memasang model terbaru.",
    },
    action: {
      label: {
        en: "Open Models Settings",
        es: "Abrir ajustes de modelos",
        id: "Buka Pengaturan Model",
      },
      target: "models",
    },
  },
  {
    id: "notice-baberu-ocr-weights-v050",
    version: "0.5.0",
    type: "info",
    badge: {
      en: "Model Update",
      es: "Actualización de modelo",
      id: "Pembaruan Model",
    },
    title: {
      en: "Baberu OCR Updated (256-Token Support)",
      es: "Baberu OCR actualizado (compatible con 256 tokens)",
      id: "Pembaruan Baberu OCR (Dukungan 256 Karakter)",
    },
    message: {
      en: "Baberu OCR has been updated to v1.2 with support for up to 256 characters per bubble, resolving cut-offs in long dialogue and improving handwriting recognition.\n\nIf you downloaded Baberu OCR previously, open Settings → Models, click Delete on Baberu OCR, then click Download to get the updated weights.",
      es: "Baberu OCR se actualizó a la versión 1.2 y ahora admite hasta 256 caracteres por bocadillo. Esto evita que se corten los diálogos largos y mejora el reconocimiento de escritura a mano.\n\nSi ya habías descargado Baberu OCR, abre Ajustes → Modelos, pulsa Eliminar en Baberu OCR y luego Descargar para obtener los pesos actualizados.",
      id: "Baberu OCR telah diperbarui ke v1.2 dengan batas pembacaan hingga 256 karakter per gelembung, mengatasi teks dialog panjang yang terpotong serta meningkatkan akurasi tulisan tangan.\n\nBagi yang sudah mengunduh Baberu OCR sebelumnya, silakan buka Settings → Models, klik Hapus (Delete) pada Baberu OCR, lalu klik Unduh (Download) untuk mendapatkan model terbaru.",
    },
    action: {
      label: {
        en: "Open Models Settings",
        es: "Abrir ajustes de modelos",
        id: "Buka Pengaturan Model",
      },
      target: "models",
    },
  },
];
