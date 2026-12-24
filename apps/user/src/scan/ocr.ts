/** Reads the text in a photo, on the phone. Nothing is uploaded and the photo is not kept. */
export async function recognise(file: File): Promise<string> {
  const { createWorker, OEM } = await import('tesseract.js');
  const at = new URL(`${import.meta.env.BASE_URL}ocr/`, document.baseURI).href;
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: `${at}worker.min.js`,
    corePath: at,
    langPath: at,
    // A blob worker would need a looser Content-Security-Policy.
    workerBlobURL: false,
  });
  try {
    return (await worker.recognize(await shrink(file))).data.text;
  } finally {
    await worker.terminate();
  }
}

/** Longest side 1600 px: enough to read, and quick on a phone. */
async function shrink(file: File): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(file);
  const by = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * by);
  canvas.height = Math.round(img.height * by);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return canvas;
}
