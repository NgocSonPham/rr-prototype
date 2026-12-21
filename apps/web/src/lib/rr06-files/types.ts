export type FileScope = {
  org: string
  project: string | null
  thread: string
}

export type FileRef = {
  revision: string
  quote?: {
    start: number
    end: number
    text: string
    block?: string
  }
  pin?: {
    x: number
    y: number
  }
}

export type FileVersion = {
  file: string
  revision: string
  version: number
  parent: string | null
  name: string
  mime: string
  size: number
  sha256: string
  source: "input" | "output"
  message: string | null
  created: string
}

export type FileList = {
  inputs: FileVersion[]
  outputs: FileVersion[]
  versions: FileVersion[]
  bindings: {
    message: string
    refs: FileRef[]
  }[]
}

export class FileError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "FileError"
    this.status = status
  }
}
