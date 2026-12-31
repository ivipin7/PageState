// Puts dist/ into one zip file, ready to upload to an extension store: npm run pack
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';

const { name, version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
const paths = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/')).sort();
const files = [], list = [];
let start = 0;
for (const path of paths) {
  const data = readFileSync(path), packed = deflateRawSync(data), inZip = Buffer.from(path.replace(/^dist\//, ''));
  // The fields that both headers share. The date is always 1 January 1980, so the same files give the same zip.
  const shared = Buffer.alloc(26);
  shared.writeUInt16LE(20, 0); shared.writeUInt16LE(8, 4); shared.writeUInt16LE(33, 8);
  shared.writeUInt32LE(crc32(data), 10); shared.writeUInt32LE(packed.length, 14); shared.writeUInt32LE(data.length, 18);
  shared.writeUInt16LE(inZip.length, 22);
  files.push(Buffer.from('PK\x03\x04'), shared, inZip, packed);
  const rest = Buffer.alloc(14);
  rest.writeUInt32LE(start, 10);
  list.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), shared, rest, inZip);
  start += 30 + inZip.length + packed.length;
}
const end = Buffer.alloc(18);
end.writeUInt16LE(paths.length, 4); end.writeUInt16LE(paths.length, 6);
end.writeUInt32LE(Buffer.concat(list).length, 8); end.writeUInt32LE(start, 12);
const zip = `${name.toLowerCase()}-${version}.zip`;
writeFileSync(zip, Buffer.concat([...files, ...list, Buffer.from('PK\x05\x06'), end]));
console.log(`Packed ${paths.length} files into ${zip}`);
