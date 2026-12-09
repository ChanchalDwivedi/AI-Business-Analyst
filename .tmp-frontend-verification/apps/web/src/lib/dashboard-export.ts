export type ExportPage = { title: string; image: Blob };

export async function stackDashboardImages(pages: ExportPage[]): Promise<Blob> {
  if (pages.length === 1) return pages[0].image;
  const images: ImageBitmap[] = [];
  try {
    for (const { image } of pages) images.push(await createImageBitmap(image));
    const width = Math.max(...images.map((image) => image.width));
    const height = images.reduce((total, image) => total + image.height, 0);
    const scale = Math.min(1, 8192 / width, 8192 / height, Math.sqrt(16_000_000 / (width * height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(width * scale));
    canvas.height = Math.max(1, Math.ceil(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image rendering is unavailable.");
    let offset = 0;
    for (const image of images) {
      const top = Math.round(offset * scale);
      offset += image.height;
      context.drawImage(image, 0, top, Math.round(image.width * scale), Math.max(1, Math.round(offset * scale) - top));
    }
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The combined image could not be created."));
    }, "image/png"));
  } finally {
    images.forEach((image) => image.close());
  }
}
