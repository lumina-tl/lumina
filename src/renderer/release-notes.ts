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

export const changelogEs: Record<string, { title: string; desc: string }> = {
  "Text gradients.": {
    title: "Degradados en el texto.",
    desc: "Añade controles para activar un degradado y elegir los colores inicial y final en el inspector de tipografía.",
  },
  "Adaptive paint cursor.": {
    title: "Cursor adaptable para el pincel.",
    desc: "El círculo del pincel y la cruz invierten automáticamente sus colores según el fondo del canvas para permanecer visibles sobre páginas claras.",
  },
  "Movable text format bar.": {
    title: "Barra de formato de texto móvil.",
    desc: "Se puede arrastrar y voltear, y se oculta automáticamente mientras escribes.",
  },
  "Text behind objects.": {
    title: "Texto detrás de objetos.",
    desc: "Permite recortar objetos del primer plano de las selecciones para colocar capas de texto detrás de la ilustración.",
  },
  "Selection auto-scroll.": {
    title: "Desplazamiento automático de selección.",
    desc: "Desplaza la vista automáticamente al arrastrar selecciones rectangulares o de lazo cerca de los bordes del canvas.",
  },
  "Pen tool with vector shapes.": {
    title: "Herramienta Pluma con formas vectoriales.",
    desc: "Añade la herramienta Pluma Bézier (P) para crear selecciones o capas de formas vectoriales editables con relleno, trazo y edición directa de nodos y manejadores.",
  },
  "Individual model unloading.": {
    title: "Descarga individual de modelos.",
    desc: "Añade un botón para descargar modelos individualmente desde sus etiquetas activas en el monitor de recursos.",
  },
  "Nightly update channel.": {
    title: "Canal de actualizaciones Nightly.",
    desc: "Añade un selector de canales Estable/Nightly en los ajustes generales y compilaciones nightly automáticas con cada cambio en la rama main.",
  },
  "Layer locking.": {
    title: "Bloqueo de capas.",
    desc: "Añade un control para bloquear o desbloquear cada capa y evitar selecciones, movimientos, ediciones o eliminaciones accidentales.",
  },
  "Project thumbnails on landing page.": {
    title: "Miniaturas de proyectos en la pantalla de inicio.",
    desc: "Los proyectos recientes `.lmi` ahora muestran una miniatura de la vista del proyecto, capturada al guardarlo.",
  },
  "Visible update installation progress.": {
    title: "Progreso visible de instalación de actualizaciones.",
    desc: "Las actualizaciones ahora muestran una barra de progreso durante la instalación y ofrecen información de estado dentro de la aplicación.",
  },
  "Photoshop-style object rotation.": {
    title: "Rotación de objetos al estilo Photoshop.",
    desc: "Sustituye el controlador de rotación dedicado por una zona de rotación alrededor de los cuadros seleccionados; mantén Mayús para ajustar en incrementos de 15°.",
  },
  "False text rotation.": {
    title: "Rotación de texto incorrecta.",
    desc: "Corrige la detección de inclinación excesiva que rotaba diálogos que debían permanecer rectos.",
  },
  "Update installer freeze on Windows.": {
    title: "Bloqueo del instalador de actualizaciones en Windows.",
    desc: "Corrige las instalaciones de actualizaciones que se detenían o fallaban debido a bloqueos de archivos de procesos en segundo plano.",
  },
  "Settings reset on update.": {
    title: "Ajustes restablecidos tras una actualización.",
    desc: "Corrige el restablecimiento de los ajustes de la aplicación a sus valores predeterminados después de actualizar.",
  },
  "Manual clean over inpainted areas.": {
    title: "Limpieza manual sobre áreas de inpainting.",
    desc: "Corrige la acción «Limpiar área», que muestreaba la imagen original en lugar de las capas de inpainting o limpieza existentes.",
  },
  "Selection persistence on Select tool.": {
    title: "Persistencia de selección en la herramienta Selección.",
    desc: "Corrige las selecciones activas que no se borraban al hacer clic en el canvas o en objetos con la herramienta Selección.",
  },
  "Tool cursor color inversion.": {
    title: "Inversión del color del cursor de herramientas.",
    desc: "Corrige la inversión de color de los cursores de pincel, selección y pluma sobre fondos claros o blancos.",
  },
  "Image layer export failure.": {
    title: "Error al exportar capas de imagen.",
    desc: "Corrige un error `drawImage` al exportar proyectos guardados que contienen objetos en capas.",
  },
  "Folder import and page context menu.": {
    title: "Importación de carpetas y menú contextual de páginas.",
    desc: "Permite importar recursivamente todas las páginas de una carpeta y cerrar desde el menú contextual una página, las demás o todas.",
  },
  "Batch pipeline mode.": {
    title: "Modo por lotes del flujo de trabajo.",
    desc: "Añade a la barra del flujo un selector de Página actual y Lote, con marcadores de finalización por página para omitir en futuras ejecuciones por lotes las etapas ya completadas (gracias a @AlanSanchez06).",
  },
  "Tiled text detection.": {
    title: "Detección de texto por mosaicos.",
    desc: "Divide las páginas altas o de gran resolución en mosaicos superpuestos y combina las detecciones mediante NMS para detectar texto de forma fiable en páginas largas (gracias a @AlanSanchez06).",
  },
  "Direct inpaint mask editing.": {
    title: "Edición directa de máscaras de limpieza.",
    desc: "Permite seleccionar una máscara de limpieza y editarla directamente con el pincel o el borrador, con opciones para deshacer y rehacer los cambios (gracias a @AlanSanchez06).",
  },
  "Export OCR text.": {
    title: "Exportación de texto OCR.",
    desc: "Añade Archivo → Exportar texto OCR para guardar en un archivo `.txt` los diálogos originales y traducidos de todas las páginas abiertas (gracias a @AlanSanchez06).",
  },
  "Spanish localization.": {
    title: "Interfaz en español.",
    desc: "Añade traducciones al español para la interfaz, las descripciones de modelos y las notas de versión, además de `README.es.md` (gracias a @AlanSanchez06).",
  },
  "Dialogue group visibility toggle.": {
    title: "Control de visibilidad de los diálogos.",
    desc: "Añade una fila virtual «Diálogos» a la lista de capas para mostrar u ocultar todas las capas de diálogo a la vez (gracias a @AlanSanchez06).",
  },
  "Pen tool line mode and stroke styles.": {
    title: "Modo de línea y estilos de trazo para la Pluma.",
    desc: "Añade el modo Línea con ajuste de ángulo de 45° al mantener Mayús, además de estilos discontinuos, extremos, uniones y anchos de trazo de hasta 200 px.",
  },
  "Layer copy, cut, and paste across pages.": {
    title: "Copiar, cortar y pegar capas entre páginas.",
    desc: "Permite copiar (Ctrl+C), cortar (Ctrl+X) y pegar (Ctrl+V) capas de texto, formas e imágenes en la misma página o entre páginas.",
  },
  "Before / After preview toggle.": {
    title: "Vista previa Antes / Después.",
    desc: "Añade un botón Antes junto a los controles de zoom para previsualizar la página original sin modificar la visibilidad de las capas. Atajo: barra invertida (\\).",
  },
  "Inverted text tool cursor.": {
    title: "Cursor invertido de la herramienta de texto.",
    desc: "Sustituye el cursor de texto del sistema por una guía en forma de I invertida, más visible sobre páginas claras y oscuras.",
  },
  "Scroll-wheel numeric controls.": {
    title: "Controles numéricos con la rueda del ratón.",
    desc: "Permite ajustar con la rueda del ratón los campos y deslizadores de herramientas; mantén Mayús para realizar cambios mayores.",
  },
  "Clean Only OCR option.": {
    title: "Opción de OCR en Solo limpieza.",
    desc: "Al ejecutar el modo Solo limpieza, puedes elegir si también quieres realizar el OCR y la traducción.",
  },
  "Folder-grouped image export.": {
    title: "Exportación de imágenes agrupada por carpeta.",
    desc: "Las páginas importadas desde una carpeta se exportan a una subcarpeta con el mismo nombre; las imágenes importadas individualmente se guardan directamente en la carpeta elegida.",
  },
  "Selection-to-detection workflow.": {
    title: "Conversión de selecciones en cuadros de detección.",
    desc: "Al convertir una selección rectangular o de lazo en un cuadro de detección, se mantiene activa la herramienta de dibujo para crear más cuadros rápidamente.",
  },
  "Cleanup mask prompt on paint.": {
    title: "Aviso para crear la máscara de limpieza.",
    desc: "Al usar el pincel, el borrador o el cubo sin una máscara de limpieza existente, aparece una confirmación para crearla inmediatamente.",
  },
  "AMD/Intel GPU provider selection.": {
    title: "Selección del proveedor de GPU para AMD e Intel.",
    desc: "Evita seleccionar CUDA en GPU que no sean NVIDIA en Windows, para que se use DirectML sin recurrir a una alternativa más lenta.",
  },
  "Stage recreation cursor handlers.": {
    title: "Controladores del cursor al recrear el canvas.",
    desc: "Vuelve a enlazar los controladores de selección y desplazamiento cada vez que se recrea el canvas de Konva después de cerrar todas las páginas.",
  },
  "Backend startup error reporting.": {
    title: "Mensajes de error al iniciar el backend.",
    desc: "Valida el intérprete de Python, admite la variable LUMINA_PYTHON y muestra errores más claros al iniciar o cargar el registro de modelos.",
  },
  "WebP export.": {
    title: "Exportación en WebP.",
    desc: "Añade WebP como formato de exportación de imágenes con control de calidad y estimación de tamaño (gracias a @AlanSanchez06).",
  },
  "Model RAM target.": {
    title: "Objetivo de RAM para modelos.",
    desc: "Añade un límite objetivo de RAM configurable (mínimo 4 GB) en Ajustes → General para descargar modelos inactivos cuando el backend supera el objetivo (gracias a @AlanSanchez06).",
  },
  "Inpaint retry variants & blending.": {
    title: "Variantes y fusión al reintentar inpainting.",
    desc: "Haz clic derecho en una máscara de limpieza para generar 3 variantes de IA y aplicar una o fusionar dos (gracias a @AlanSanchez06).",
  },
  "Solid-color bubble cleanup.": {
    title: "Limpieza directa de globos de color sólido.",
    desc: "Los globos con fondo uniforme se limpian directamente sin cargar el modelo ONNX de LaMa, acelerando el proceso y ahorrando memoria (gracias a @AlanSanchez06).",
  },
  "Pipeline stage snapshots & auto-save.": {
    title: "Instantáneas por etapa y autoguardado del flujo.",
    desc: "El flujo guarda el historial tras cada etapa, informa la etapa exacta si hay error y guarda automáticamente proyectos `.lmi` al finalizar (gracias a @AlanSanchez06).",
  },
  "Post-inpaint detection box toggle.": {
    title: "Control de cuadros de detección tras la limpieza.",
    desc: "El botón para mostrar u ocultar los cuadros de detección permanece disponible después del inpainting (gracias a @AlanSanchez06).",
  },
  "DirectML vs CUDA runtime selection.": {
    title: "Selección de runtime DirectML frente a CUDA.",
    desc: "Evita que un runtime CUDA antiguo en los datos del usuario sobrescriba el proveedor incluido en una instalación DirectML (gracias a @AlanSanchez06).",
  },
  "Spanish & Indonesian UI localization.": {
    title: "Localización en español e indonesio.",
    desc: "Completa las traducciones al español del mercado de fuentes y notas de la versión, y sincroniza las claves faltantes en indonesio (gracias a @AlanSanchez06).",
  },
  "Text box premature line wrapping.": {
    title: "Ajuste de líneas en cuadros de texto.",
    desc: "Corrige los saltos de línea prematuros en cuadros manuales y redimensionados para usar el ancho completo del cuadro.",
  },
  "PaddleOCR-VL OCR model.": {
    title: "Modelo OCR PaddleOCR-VL eliminado.",
    desc: "Elimina el modelo experimental PaddleOCR-VL, su dependencia `tokenizers` y la documentación asociada.",
  },
  "Character-level text wrap fallback.": {
    title: "Ajuste de línea por carácter.",
    desc: "Las palabras largas que superan un cuadro de texto estrecho ahora se dividen en la línea siguiente en lugar de recortarse horizontalmente.",
  },
  "Mask editing mode.": {
    title: "Modo de edición de máscaras.",
    desc: "Permite editar parches de inpainting con contorno de cuadro, superposición alfa opcional y herramientas de pincel, borrador y cubo.",
  },
  "Parallel translate and inpaint.": {
    title: "Traducción e inpainting en paralelo.",
    desc: "La traducción y el inpainting ahora se ejecutan simultáneamente en el flujo completo y pueden iniciarse por separado con progreso combinado.",
  },
  "Per-page detection box visibility.": {
    title: "Visibilidad de cuadros de detección por página.",
    desc: "La detección y el inpainting ahora alternan la visibilidad de los cuadros de detección por página en lugar de hacerlo globalmente.",
  },
  "GPU VRAM growth across runs and tiles.": {
    title: "Crecimiento de VRAM entre ejecuciones y mosaicos.",
    desc: "Desactiva la expansión en potencia de dos del área de memoria CUDA en modelos ONNX y reduce el área de GPU tras cada inferencia de RF-DETR.",
  },
  "Post-update startup timeout.": {
    title: "Tiempo de espera tras actualizar.",
    desc: "Aumenta a 45 s el tiempo de espera de comprobación del backend de Python para arranques en frío después de actualizar.",
  },
  "Pipeline resume & rerun prompt.": {
    title: "Reanudación y confirmación al reejecutar el flujo.",
    desc: "Reanuda desde las etapas pendientes en lugar de reiniciar desde la detección, y solicita confirmación antes de volver a ejecutar un flujo completado.",
  },
  "Linux AppImage auto-updates.": {
    title: "Actualizaciones automáticas de AppImage en Linux.",
    desc: "Añade canales de actualización para Linux (`linux-cpu` y `linux-cuda`) y generación de `.blockmap` para actualizaciones diferenciales en AppImage.",
  },
  "Standalone base Python & runtime delivery.": {
    title: "Entrega independiente de Python base y runtime.",
    desc: "Separa Python y los paquetes de ONNX Runtime DirectML/CPU en archivos independientes descargados en el primer inicio para mantener instaladores ligeros y actualizaciones diferenciales pequeñas.",
  },
  "Nightly differential updates & runtime hash check.": {
    title: "Actualizaciones diferenciales Nightly y verificación de hash.",
    desc: "Conserva los últimos 10 archivos `.blockmap` por variante en las compilaciones nightly y exige coincidencia de versión y SHA-512 antes de omitir actualizaciones del runtime.",
  },
};

export function resolveLocalized(text: LocalizedText | undefined, lang: string): string {
  if (!text) return "";
  if (typeof text === "string") return text;
  return text[lang] || text.en || Object.values(text)[0] || "";
}

export const developerNotices: DeveloperNotice[] = [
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
