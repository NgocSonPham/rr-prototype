// A .json bundle picked in Knowledge › Import files opens the bundle import
// screen with that file already chosen, so every file starts from one button.

let pending: File | null = null

export function handBundle(file: File) {
  pending = file
}

export function handedBundle(): File | null {
  return pending
}

export function clearHandedBundle() {
  pending = null
}
