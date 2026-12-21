// A classic script loads from the widget's origin with the embed's nonce,
// just like the chat bundle. Each composer owns its load and selection.
function loadEmojiChoices(ctx) {
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = ctx.resolve('/dist/rr-widget-emoji.js')
    if (ctx.nonce) script.nonce = ctx.nonce
    const finish = (choices) => {
      clearTimeout(timeout)
      script.remove()
      resolve(choices)
    }
    const timeout = setTimeout(finish, 5000)
    script.onload = () => finish(script.rrEmojiChoices)
    script.onerror = () => finish()
    document.head.append(script)
  })
}

export const isImeKey = (event) => event.isComposing || event.keyCode === 229

export function createComposerEmoji(ctx, tools, input, copy, composing, onDraftChange) {
  const toggle = tools.querySelector('.emojiToggle')
  const picker = tools.querySelector('.emojiPicker')
  const feedback = tools.querySelector('.emojiFeedback')
  let range
  let loading
  let firstChoice

  function close(restoreFocus = false) {
    if (!range) return false
    const { start, end, direction } = range
    range = null
    toggle.setAttribute('aria-expanded', 'false')
    picker.inert = true
    if (restoreFocus) {
      input.focus({ preventScroll: true })
      input.setSelectionRange(start, end, direction)
    }
    return true
  }

  function choose(emoji) {
    if (!range || input.readOnly || composing()) return
    const { start, end } = range
    if (input.value.length - (end - start) + emoji.length > input.maxLength) {
      feedback.textContent = copy.emojiLimit
      return
    }
    input.setRangeText(emoji, start, end, 'end')
    range = { start: input.selectionStart, end: input.selectionEnd, direction: 'none' }
    onDraftChange()
    close(true)
  }

  // Keep the native range intact until a pointer actually activates the button.
  toggle.addEventListener('mousedown', (event) => {
    if (ctx.root.activeElement === input) event.preventDefault()
  })
  toggle.addEventListener('click', async (event) => {
    if (close(true) || input.readOnly || composing()) return
    const selection = { start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection }
    range = selection
    toggle.focus({ preventScroll: true })
    toggle.setAttribute('aria-expanded', 'true')
    picker.inert = false
    if (!firstChoice) {
      feedback.textContent = copy.emojiLoading
      loading ||= loadEmojiChoices(ctx)
      const createChoices = await loading
      loading = null
      if (range !== selection) return
      if (!createChoices) {
        feedback.textContent = copy.emojiError
        return
      }
      const choices = createChoices(ctx.lang, choose)
      firstChoice = choices.firstElementChild
      picker.prepend(choices)
    }
    feedback.textContent = ''
    if (event.detail === 0) firstChoice.focus({ preventScroll: true })
  })
  const dismissOutside = (event) => {
    if (range && !event.composedPath().includes(tools)) close()
  }
  // Space does not set :active on focused buttons in every browser.
  const keyboardPress = (event) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.target.toggleAttribute('data-pressed', event.type === 'keydown')
    }
  }
  tools.addEventListener('keydown', keyboardPress)
  tools.addEventListener('keyup', keyboardPress)
  tools.addEventListener('focusout', (event) => event.target.removeAttribute('data-pressed'))
  document.addEventListener('pointerdown', dismissOutside)
  document.addEventListener('focusin', dismissOutside)
  return { close }
}
