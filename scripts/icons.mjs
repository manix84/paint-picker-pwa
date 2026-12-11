import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const chunk = (name, data) => {
  const content = Buffer.concat([Buffer.from(name), data]);
  const prefix = Buffer.alloc(4);
  const suffix = Buffer.alloc(4);
  prefix.writeUInt32BE(data.length);
  suffix.writeUInt32BE(crc32(content));
  return Buffer.concat([prefix, content, suffix]);
};

for (const [name, size, radius] of [['icon-192', 192, .35], ['icon-512', 512, .35], ['maskable-512', 512, .27]]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = 1 + size * 3;
  const pixels = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + .5) / size - .5;
      const dy = (y + .5) / size - .5;
      const distance = Math.abs(dx) + Math.abs(dy);
      const rgb = distance > radius ? [48, 72, 60]
        : distance < radius * .39 ? [185, 104, 89] : [233, 216, 184];
      pixels.set(rgb, y * stride + 1 + x * 3);
    }
  }
  writeFileSync(`public/${name}.png`, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0)),
  ]));
}
