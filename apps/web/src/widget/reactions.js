const reactionChoices = ['👍', '❤️']
const validReaction = (value) => reactionChoices.includes(value)
export const storedMessageId = (id) => typeof id === 'string' && id !== 'greeting' && !id.startsWith('local-') && !id.startsWith('response-')

export function createWidgetReactions({ root, copy, node, status, send, render, enabled, closeOnSuccess }) {
  const entries = new Map()
  const pending = new Map()
  let revision = 0
  let picker

  function close(restoreFocus = false) {
    if (!picker) return false
    const { trigger, choices } = picker
    picker = null
    choices.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true })
    return true
  }

  function reset() {
    revision++
    pending.clear()
    entries.clear()
    status.textContent = ''
    close()
  }

  function capability(next) {
    if (enabled === next) return
    enabled = next
    if (!enabled) reset()
  }

  function snapshot(data, ids, before = revision) {
    if (!data || typeof data.enabled !== 'boolean' || before !== revision) return
    capability(data.enabled)
    if (!enabled) return
    for (const id of ids) {
      if (pending.has(id)) continue
      const value = data.entries?.[id]
      if (validReaction(value) || value === null) entries.set(id, value)
      else entries.delete(id)
    }
  }

  function button(label, className) {
    const element = node('button', className)
    element.type = 'button'
    element.setAttribute('aria-label', label)
    return element
  }

  const labels = new Map([[reactionChoices[0], copy.thumbsUp], [reactionChoices[1], copy.heart]])
  const motion = matchMedia('(prefers-reduced-motion: reduce)')

  async function choose(messageId, value, element, pointer) {
    if (!enabled || pending.has(messageId)) return
    const selectionPicker = picker
    const reaction = entries.get(messageId) === value ? null : value
    const request = ++revision
    pending.set(messageId, request)
    if (pointer && !motion.matches) element.animate(
      [{ transform: 'scale(.95)', opacity: .72 }, { transform: 'scale(1)', opacity: 1 }],
      { duration: 140, easing: 'cubic-bezier(.23,1,.32,1)' },
    )
    status.textContent = ''
    render()
    const result = await send(messageId, reaction)
    if (pending.get(messageId) !== request) return
    pending.delete(messageId)
    // A poll dispatched while the write was pending can still contain the old value.
    revision++
    if (result.error === 'reactions_disabled') {
      capability(false)
    } else if (result.ok) {
      entries.set(messageId, validReaction(result.reaction) ? result.reaction : null)
      status.textContent = result.reaction ? copy.reactionSaved : copy.reactionRemoved
    } else if (result.error !== 'session_replaced') {
      status.textContent = copy.reactionFailed
    }
    render()
    if (closeOnSuccess && result.ok && picker && picker === selectionPicker) {
      close(picker.choices.contains(root.activeElement))
    }
  }

  function controls(id) {
    const wrapper = node('div', 'reactionControls')
    const trigger = button(copy.react, 'reactionTrigger')
    trigger.textContent = '♡'
    trigger.setAttribute('aria-expanded', 'false')
    trigger.setAttribute('aria-controls', 'rr-reactions-' + id)
    const choices = node('div', 'reactionChoices')
    choices.id = 'rr-reactions-' + id
    choices.hidden = true
    choices.setAttribute('role', 'group')
    choices.setAttribute('aria-label', copy.react)
    const options = reactionChoices.map((reaction) => {
      const option = button(labels.get(reaction), 'reactionOption')
      option.textContent = reaction
      option.addEventListener('click', (event) => void choose(id, reaction, option, event.detail > 0))
      choices.append(option)
      return option
    })
    wrapper.append(trigger, choices)
    trigger.addEventListener('click', (event) => {
      const wasOpen = picker?.trigger === trigger
      close()
      if (wasOpen) return
      picker = { trigger, choices }
      choices.hidden = false
      trigger.setAttribute('aria-expanded', 'true')
      if (event.detail === 0) (options.find((option) => option.getAttribute('aria-pressed') === 'true') || options[0])
        .focus({ preventScroll: true })
    })
    return { wrapper, trigger, options }
  }

  function update(entry, message, hidden) {
    const id = message.id
    const visitor = message.from === 'visitor'
    const active = enabled && !hidden && entries.has(id)
    if (!active) {
      if (picker?.trigger && entry.el.contains(picker.trigger)) close()
      entry.reactions?.wrapper.remove()
      entry.reactions = null
      return
    }
    if (!entry.reactions) {
      if (visitor) {
        const wrapper = node('div', 'agentReaction')
        wrapper.setAttribute('role', 'img')
        entry.reactions = { wrapper }
      } else {
        entry.reactions = controls(id)
      }
      entry.el.append(entry.reactions.wrapper)
    }
    const { wrapper, trigger, options } = entry.reactions
    const reaction = entries.get(id)
    if (visitor) {
      // Reserve the same small slot before and after an acknowledgment.
      wrapper.textContent = reaction || ''
      wrapper.setAttribute('aria-label', reaction ? copy.agentReaction(labels.get(reaction)) : '')
      wrapper.setAttribute('aria-hidden', reaction ? 'false' : 'true')
      return
    }
    trigger.textContent = reaction || '♡'
    trigger.dataset.selected = String(Boolean(reaction))
    trigger.setAttribute('aria-label', reaction ? copy.changeReaction(labels.get(reaction)) : copy.react)
    options.forEach((option, index) => {
      option.setAttribute('aria-pressed', String(reaction === reactionChoices[index]))
      option.setAttribute('aria-disabled', String(pending.has(id)))
    })
  }

  function prune(ids) {
    for (const id of entries.keys()) if (!ids.has(id)) entries.delete(id)
    if (picker && !picker.trigger.isConnected) close()
  }

  root.addEventListener('focusin', (event) => {
    if (picker && !picker.trigger.parentElement?.contains(event.target)) close()
  })
  root.addEventListener('pointerdown', (event) => {
    if (picker && !picker.trigger.parentElement?.contains(event.target)) close()
  })

  return { update, prune, close, reset, capability, snapshot, revision: () => revision }
}
