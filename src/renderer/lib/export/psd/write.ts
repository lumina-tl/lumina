/** Serialize PSD object to bytes via ag-psd. */
import { writePsd } from "ag-psd";
import type { Psd } from "ag-psd";

/** Serialize a PSD document to a Uint8Array. */
export function serializePsd(psd: Psd): Uint8Array {
  const buf = writePsd(psd, {
    generateThumbnail: true,
    trimImageData: true,
    noBackground: true, // treat bottom layer as regular, not locked background
  });
  return new Uint8Array(buf);
}
