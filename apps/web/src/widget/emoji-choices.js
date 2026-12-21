// This asset is requested only after the visitor opens the composer picker.
(() => {
  const choices = [
    ['😀', 'Grinning face', 'Mặt cười'],
    ['😊', 'Smiling face', 'Mỉm cười'],
    ['😂', 'Tears of joy', 'Cười ra nước mắt'],
    ['🤔', 'Thinking face', 'Đang suy nghĩ'],
    ['👋', 'Waving hand', 'Vẫy tay'],
    ['👍', 'Thumbs up', 'Ngón tay cái giơ lên'],
    ['🙏', 'Folded hands', 'Chắp tay'],
    ['❤️', 'Red heart', 'Trái tim đỏ'],
    ['🙌', 'Raised hands', 'Giơ hai tay'],
    ['🎉', 'Party popper', 'Pháo giấy'],
    ['✨', 'Sparkles', 'Lấp lánh'],
    ['📚', 'Books', 'Sách'],
  ]

  document.currentScript.rrEmojiChoices = (language, choose) => {
    const grid = document.createElement('div')
    grid.className = 'emojiChoices'
    for (const [emoji, en, vi] of choices) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'emojiChoice'
      button.textContent = emoji
      button.setAttribute('aria-label', language === 'vi' ? vi : en)
      button.addEventListener('click', () => choose(emoji))
      grid.append(button)
    }
    return grid
  }
})()
