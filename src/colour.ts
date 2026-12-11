import Color from 'colorjs.io';

export type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Shade = { id: string; name: string; code: string; brand: string; hex: string };
export type Palette = {
  version: 1; name: string; source: string; sourceUrl?: string; supplier?: string;
  dataType: 'demo' | 'digital' | 'measured'; shades: Shade[];
};

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const field = (item: Record<string, unknown>, key: string, context: string) => {
  const value = item[key];
  if (typeof value !== 'string' || !value.trim() || value.length > 400) {
    throw new Error(`${context}: ${key} must be text between 1 and 400 characters.`);
  }
  return value.trim();
};

export const parsePalette = (input: unknown): Palette => {
  if (!record(input) || input.version !== 1) throw new Error('Expected a palette with version 1.');
  const { dataType, shades, sourceUrl } = input;
  if (dataType !== 'demo' && dataType !== 'digital' && dataType !== 'measured') {
    throw new Error('dataType must be demo, digital or measured.');
  }
  if (!Array.isArray(shades) || shades.length < 1 || shades.length > 5000) {
    throw new Error('Provide between 1 and 5,000 shades.');
  }
  if (sourceUrl !== undefined && (typeof sourceUrl !== 'string' || !URL.canParse(sourceUrl)
    || !['https:', 'http:'].includes(new URL(sourceUrl).protocol))) {
    throw new Error('sourceUrl must be an absolute HTTP or HTTPS URL.');
  }
  const ids = new Set<string>();
  return {
    version: 1, dataType, sourceUrl,
    supplier: input.supplier === undefined ? undefined : field(input, 'supplier', 'Palette'),
    name: field(input, 'name', 'Palette'), source: field(input, 'source', 'Palette'),
    shades: shades.map((item: unknown, index) => {
      const label = `Shade ${index + 1}`;
      if (!record(item)) throw new Error(`${label} must be an object.`);
      const id = field(item, 'id', label);
      if (ids.has(id)) throw new Error(`Duplicate shade ID: ${id}.`);
      ids.add(id);
      const hex = field(item, 'hex', label);
      if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`${label}: hex must use #RRGGBB.`);
      return { id, hex, name: field(item, 'name', label), code: field(item, 'code', label),
        brand: field(item, 'brand', label) };
    }),
  };
};

export const paletteSupplier = ({ supplier, sourceUrl, dataType }: Palette) => {
  if (dataType === 'demo') return undefined;
  if (supplier) return supplier;
  const hostname = sourceUrl && new URL(sourceUrl).hostname;
  return hostname === 'diy.com' || hostname?.endsWith('.diy.com') ? 'B&Q' : undefined;
};

export const rank = (hex: string, palette: Palette) => {
  const sample = new Color(hex).to('lab');
  return palette.shades.map(shade => ({
    ...shade, distance: sample.deltaE2000(new Color(shade.hex).to('lab')),
  })).sort((a, b) => a.distance - b.distance || (a.id < b.id ? -1 : 1)).slice(0, 3);
};

export const clamp = (value: number, size: number) => Math.max(0, Math.min(size - 1, Math.floor(value)));

export const mapPoint = (point: Point, box: Size, image: Size): Point | undefined => {
  const scale = Math.min(box.width / image.width, box.height / image.height);
  if (scale <= 0) return;
  const x = (point.x - (box.width - image.width * scale) / 2) / scale;
  const y = (point.y - (box.height - image.height * scale) / 2) / scale;
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  return { x: Math.floor(x), y: Math.floor(y) };
};

export const samplePatch = (image: ImageData, point: Point, radius = 3) => {
  const channels = [[], [], []] as number[][];
  let clipped = 0;
  let glare = 0;
  for (let y = clamp(point.y - radius, image.height); y <= clamp(point.y + radius, image.height); y++) {
    for (let x = clamp(point.x - radius, image.width); x <= clamp(point.x + radius, image.width); x++) {
      const offset = (y * image.width + x) * 4;
      if (image.data[offset + 3] < 250) continue;
      const rgb = [image.data[offset], image.data[offset + 1], image.data[offset + 2]];
      if (rgb.some(value => value <= 3 || value >= 252)) clipped++;
      if (rgb.every(value => value >= 240)) glare++;
      channels.forEach((values, i) => values.push(rgb[i]));
    }
  }
  const count = channels[0].length;
  if (!count) return;
  const quantile = (values: number[], fraction: number) => values[Math.floor((count - 1) * fraction)];
  channels.forEach(values => values.sort((a, b) => a - b));
  const hex = '#' + channels.map(values => quantile(values, 0.5).toString(16).padStart(2, '0')).join('');
  return { hex, glare: glare / count >= 0.2, clipped: clipped / count >= 0.2,
    mixed: channels.some(values => quantile(values, 0.9) - quantile(values, 0.1) >= 35) };
};
