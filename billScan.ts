// Reads text from a photo of a bill, entirely in the browser (nothing is uploaded anywhere).
// The OCR engine and its English data download once from a CDN the first time it is used.

async function downscale(file: File, maxSide = 1800): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const ratio = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * ratio);
  canvas.height = Math.round(bmp.height * ratio);
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "grayscale(1) contrast(1.25)";
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error("Could not read image"))), "image/png"));
}

export async function scanBillImage(file: File, onProgress: (fraction: number) => void): Promise<string> {
  const img = await downscale(file);
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(m.progress);
    }
  });
  try {
    const { data } = await worker.recognize(img);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
