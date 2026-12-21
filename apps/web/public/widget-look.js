/*! Revenues Rocket website chat appearance. */
(() => {
  'use strict'
  const script = document.currentScript
  const ctx = script?.rrWidget
  if (!ctx) return

  const { config, data, launch } = ctx
  const orb = launch.querySelector('.orb')

  function uploadedImage(value) {
    const maxBytes = 128 * 1024
    const maxLength = 4 * Math.ceil(maxBytes / 3) + 'data:image/svg+xml;base64,'.length
    if (typeof value !== 'string' || value.length > maxLength) return null
    const payload = /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value)?.[1]
    if (!payload || payload.length % 4 !== 0) return null
    const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
    return payload.length * 3 / 4 - padding <= maxBytes ? value : null
  }

  function showIcon(src, size) {
    const image = document.createElement('img')
    image.alt = ''
    image.width = image.height = size
    image.addEventListener('error', () => { orb.textContent = '✦' }, { once: true })
    image.src = src
    orb.replaceChildren(image)
    return image
  }

  config.avatarUrl = config.avatarUrl || uploadedImage(data.avatarUrl)
  const icon = uploadedImage(data.launcherIcon)
  if (icon) showIcon(icon, 28)
  else if (['💬', '?'].includes(data.launcherIcon)) orb.textContent = data.launcherIcon
  else if (config.avatarUrl) {
    // No launcher icon chosen: the chat button shows the assistant's picture.
    showIcon(config.avatarUrl, 54).style.cssText = 'border-radius:50%;object-fit:cover;box-sizing:border-box;border:var(--rr-avatar-stroke,none)'
  }
  ctx.ready = true
})()
