import { readFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { FloatType } from 'three'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'

// Supply the installed sharp package.json path; originals are never overwritten.
const require = createRequire(process.argv[2])
const sharp = require('sharp')
const input = 'public/textures/sand/gravel_floor_04_'
const output = 'public/textures/sand-web'
await mkdir(output, { recursive: true })
await sharp(`${input}diff_4k.jpg`).resize(1024, 1024).webp({ quality: 85 }).toFile(`${output}/color.webp`)
await sharp(`${input}disp_4k.png`).resize(1024, 1024).png().toFile(`${output}/height.png`)
for (const [suffix, name] of [['nor_gl', 'normal'], ['rough', 'roughness']]) {
  const buffer = await readFile(`${input}${suffix}_4k.exr`)
  const texture = new EXRLoader().setDataType(FloatType).parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength))
  const channels = texture.data.length / (texture.width * texture.height)
  const pixels = new Uint8Array(texture.width * texture.height * 3)
  for (let i = 0; i < texture.width * texture.height; i += 1) {
    for (let c = 0; c < 3; c += 1) pixels[i * 3 + c] = Math.round(Math.max(0, Math.min(1, texture.data[i * channels + Math.min(c, channels - 1)])) * 255)
  }
  await sharp(pixels, { raw: { width: texture.width, height: texture.height, channels: 3 } })
    .resize(1024, 1024).png().toFile(`${output}/${name}.png`)
}
console.log('Created 1024px sand textures in', output)
