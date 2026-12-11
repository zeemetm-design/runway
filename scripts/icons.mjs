// Renders the app icons from SVG with the preinstalled Chromium (Playwright).
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
const require = createRequire(import.meta.url)
let pw
try { pw = require('playwright') } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright') }
const { chromium } = pw
import { writeFileSync } from 'node:fs'

const art = (pad) => `
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#10b981"/><stop offset="1" stop-color="#0f766e"/></linearGradient></defs>
  <g transform="translate(${pad} ${pad}) scale(${(512 - 2 * pad) / 512})">
    <path d="M96 368 L208 256 L288 320 L416 176" fill="none" stroke="#fff" stroke-width="44" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M336 168 H424 V256" fill="none" stroke="#fff" stroke-width="44" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="96" y="408" width="320" height="20" rx="10" fill="#fff" opacity=".45"/>
  </g>`
const square = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="url(#g)"/>${art(pad)}</svg>`
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="url(#g)"/>${art(40)}</svg>`

writeFileSync('public/icon.svg', rounded)

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [file, size, svg] of [
  ['public/apple-touch-icon-180x180.png', 180, square(48)],
  ['public/pwa-192x192.png', 192, square(48)],
  ['public/pwa-512x512.png', 512, square(48)],
  ['public/maskable-512x512.png', 512, square(110)],
]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
  await page.screenshot({ path: file, omitBackground: false })
}
await browser.close()
console.log('icons written')
