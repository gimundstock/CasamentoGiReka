#!/usr/bin/env node
/**
 * Gives every invitation its own page at its own address
 * (giovannaerenato.com.br/tiaitala): a copy of the built index.html in
 * <distDir>/<slug>/index.html, so a shared link answers 200 and shows its
 * preview. The page itself finds the invitation from the address.
 *
 *   node scripts/guest-pages.mjs <distDir>
 *
 * Needs VITE_APPSCRIPT_URL and PHOTO_SYNC_TOKEN (the backend's guestLinks
 * lists every invitation, so it's behind the same token as the photos).
 *
 * Never fails the deploy: on any trouble it warns, and the addresses still
 * open through 404.html (the same page, answered with a 404).
 */
import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'

const distDir = process.argv[2]
const { VITE_APPSCRIPT_URL: appUrl, PHOTO_SYNC_TOKEN: token } = process.env

const warn = (msg) =>
  console.log(process.env.GITHUB_ACTIONS ? `::warning::Guest pages: ${msg}` : `⚠ ${msg}`)

async function main() {
  if (!distDir) throw new Error('usage: guest-pages.mjs <distDir>')
  if (!appUrl || !token) {
    warn('VITE_APPSCRIPT_URL or PHOTO_SYNC_TOKEN not set, skipping')
    return
  }
  const url = `${appUrl}?action=guestLinks&token=${encodeURIComponent(token)}&t=${Date.now()}`
  const answer = await (await fetch(url, { redirect: 'follow' })).json()
  if (!Array.isArray(answer.slugs)) {
    warn(`the backend answered ${JSON.stringify(answer).slice(0, 200)}`)
    return
  }
  // Letters and digits only (they become folder names), and never one of the
  // site's own folders (assets, photos…).
  const taken = new Set(await readdir(distDir))
  const slugs = answer.slugs.filter(
    (s) => typeof s === 'string' && /^[a-z0-9]{3,80}$/.test(s) && !taken.has(s)
  )
  for (const slug of slugs) {
    await mkdir(join(distDir, slug), { recursive: true })
    await copyFile(join(distDir, 'index.html'), join(distDir, slug, 'index.html'))
  }
  console.log(`Guest pages: ${slugs.length} of ${answer.slugs.length} addresses`)
}

main().catch((err) => warn(String(err)))
