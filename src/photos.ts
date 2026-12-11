const maxSide = 1600;

export const freeze = (source: CanvasImageSource, width: number, height: number) => {
  if (!width || !height) throw new Error('The image is still loading.');
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { colorSpace: 'srgb' });
  if (!context) throw new Error('Image processing is unavailable in this browser.');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { pixels: context.getImageData(0, 0, canvas.width, canvas.height), preview: canvas.toDataURL('image/png') };
};

export type Frame = ReturnType<typeof freeze>;

export const loadPhoto = async (file: File) => {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a photo under 20 MB.');
  const { imageSize } = await import('image-size');
  let dimensions;
  try {
    dimensions = imageSize(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error('Choose a valid JPEG, PNG or WebP photo.');
  }
  const { width, height, type } = dimensions;
  if (!['jpg', 'png', 'webp'].includes(type ?? '') || width * height > 50_000_000 || Math.max(width, height) > 12000) {
    throw new Error('Choose a JPEG, PNG or WebP photo up to 50 megapixels and 12,000 pixels per side.');
  }
  const url = URL.createObjectURL(file);
  try {
    return await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
};

export const loadImage = async (url: string) => {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error('This photo could not be decoded.');
  }
  return freeze(image, image.naturalWidth, image.naturalHeight);
};
