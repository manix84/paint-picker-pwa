import Color from 'colorjs.io';
import { describe, expect, it } from 'vitest';
import { mapPoint, parsePalette, rank, samplePatch } from './colour';
import demo from './demo.json';

describe('sampling', () => {
  it('maps resized and letterboxed points and ignores the margins', () => {
    const box = { width: 200, height: 200 };
    const image = { width: 400, height: 200 };
    expect(mapPoint({ x: 100, y: 50 }, box, image)).toEqual({ x: 200, y: 0 });
    expect(mapPoint({ x: 100, y: 49 }, box, image)).toBeUndefined();
    expect(mapPoint({ x: 200, y: 100 }, box, image)).toBeUndefined();
  });

  it('uses medians at edges and detects a bright outlier', () => {
    const image = { width: 2, height: 2, colorSpace: 'srgb' as const,
      data: new Uint8ClampedArray([40, 80, 120, 255, 40, 80, 120, 255, 40, 80, 120, 255, 255, 255, 255, 255]) };
    expect(samplePatch(image, { x: 0, y: 0 })).toEqual({
      hex: '#285078', glare: true, clipped: true, mixed: false,
    });
    expect(samplePatch({ ...image, data: new Uint8ClampedArray(16) }, { x: 0, y: 0 })).toBeUndefined();
    image.data.set([180, 180, 180, 255], 4);
    expect(samplePatch(image, { x: 1, y: 1 })?.mixed).toBe(true);
  });
});

describe('palette matching', () => {
  it('rejects bad versions, duplicate IDs, and invalid colours', () => {
    expect(() => parsePalette({ ...demo, version: 2 })).toThrow(/version/);
    expect(() => parsePalette({ ...demo, shades: [demo.shades[0], demo.shades[0]] })).toThrow(/Duplicate/);
    expect(() => parsePalette({ ...demo, shades: [{ ...demo.shades[0], hex: '#cafe' }] })).toThrow(/RRGGBB/);
  });

  it('checks the published Sharma, Wu and Dalal reference pair and zero distance', () => {
    const a = new Color('lab', [50, 2.6772, -79.7751]);
    const b = new Color('lab', [50, 0, -82.7485]);
    expect(a.deltaE2000(b)).toBeCloseTo(2.0425, 4);
    expect(a.deltaE2000(a)).toBe(0);
  });

  it('ranks exact matches first, breaks ties by ID, and handles a small palette', () => {
    const shade = demo.shades[0];
    const palette = parsePalette({ ...demo, shades: [{ ...shade, id: 'z' }, { ...shade, id: 'a' }] });
    expect(rank(shade.hex, palette).map(({ id, distance }) => [id, distance])).toEqual([['a', 0], ['z', 0]]);
    expect(rank(shade.hex, parsePalette(demo))).toHaveLength(3);
  });
});
