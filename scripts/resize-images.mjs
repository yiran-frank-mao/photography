import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imagesDir = path.join(root, 'images');
const fullsDir = path.join(imagesDir, 'fulls');
const thumbsDir = path.join(imagesDir, 'thumbs');
const sizesFile = path.join(root, '_data', 'photos.json');
const supportedExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tif', '.tiff']);

async function recompressThumbs() {
    const entries = await readdir(thumbsDir, { withFileTypes: true });
    const files = entries.filter(entry => entry.isFile() && supportedExtensions.has(path.extname(entry.name).toLowerCase()));
    let processed = 0;

    for (const entry of files) {
        const target = path.join(thumbsDir, entry.name);
        const temp = `${target}.tmp`;
        await sharp(target)
            .rotate()
            .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 82, mozjpeg: true })
            .toFile(temp);
        await rename(temp, target);
        processed++;
    }
    process.stdout.write(`Optimized ${processed} thumbnails in images/thumbs/\n`);
}

async function ingestNewImages() {
    await mkdir(fullsDir, { recursive: true });
    await mkdir(thumbsDir, { recursive: true });

    const entries = await readdir(imagesDir, { withFileTypes: true });
    const files = entries.filter(entry => entry.isFile() && supportedExtensions.has(path.extname(entry.name).toLowerCase()));

    for (const entry of files) {
        const source = path.join(imagesDir, entry.name);
        const outName = `${path.parse(entry.name).name}.jpg`;

        await sharp(source)
            .rotate()
            .resize({ width: 2048, withoutEnlargement: true })
            .keepExif()
            .jpeg({ quality: 86, mozjpeg: true })
            .toFile(path.join(fullsDir, outName));

        await sharp(source)
            .rotate()
            .resize({ width: 640, height: 640, fit: 'cover', position: 'attention', withoutEnlargement: true })
            .jpeg({ quality: 82, mozjpeg: true })
            .toFile(path.join(thumbsDir, outName));

        await rm(source);
    }
    process.stdout.write(`Processed ${files.length} source images into images/fulls/ and images/thumbs/\n`);
}

// The gallery lays photos out from these sizes before they download, so rows never jump.
async function writeSizes() {
    const entries = await readdir(fullsDir, { withFileTypes: true });
    const names = entries
        .filter(entry => entry.isFile() && supportedExtensions.has(path.extname(entry.name).toLowerCase()))
        .map(entry => entry.name)
        .sort();
    const sizes = {};
    for (const name of names) {
        const metadata = await sharp(path.join(fullsDir, name)).metadata();
        const { width, height } = metadata.autoOrient || metadata;
        sizes[name] = { width, height };
    }
    await mkdir(path.dirname(sizesFile), { recursive: true });
    await writeFile(sizesFile, `${JSON.stringify(sizes, null, 2)}\n`);
    process.stdout.write(`Recorded the sizes of ${names.length} photos in _data/photos.json\n`);
}

if (process.argv.includes('--recompress-thumbs')) {
    await recompressThumbs();
} else if (!process.argv.includes('--sizes')) {
    await ingestNewImages();
}
await writeSizes();
