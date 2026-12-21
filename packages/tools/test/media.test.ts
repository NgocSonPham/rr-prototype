import assert from "node:assert/strict"
import test from "node:test"

import {
  BUILTIN_TOOLS,
  PLACEHOLDER_IMAGE_BASE,
  ToolError,
  createMediaGenerateTool,
  mediaGenerate,
  placeholderImageUrl,
} from "../src/index.ts"

test("media.generate is a built-in write tool, so Inky's seeded tool now exists (#96)", () => {
  const tool = BUILTIN_TOOLS.find((candidate) => candidate.name === "media.generate")
  assert.ok(tool, "media.generate is missing from BUILTIN_TOOLS")
  assert.equal(tool.effect, "write")
  assert.deepEqual(tool.input_schema.required, ["prompt"])
  assert.ok(mediaGenerate)
})

test("placeholderImageUrl is a fixed public URL with the aspect's size and the prompt", () => {
  const url = placeholderImageUrl("Book launch cover", "portrait")
  assert.equal(
    url,
    `${PLACEHOLDER_IMAGE_BASE}/1080x1350/png?text=Book%20launch%20cover`,
  )
  assert.equal(placeholderImageUrl("Wide", "landscape"), `${PLACEHOLDER_IMAGE_BASE}/1200x630/png?text=Wide`)
  assert.equal(placeholderImageUrl("Square", "square"), `${PLACEHOLDER_IMAGE_BASE}/1080x1080/png?text=Square`)
  // Same prompt -> same URL, so a retry does not churn the post.
  assert.equal(placeholderImageUrl("Book launch cover", "portrait"), url)
})

test("with no provider it is a dry run that says nothing was generated", async () => {
  const result = (await mediaGenerate.run({ prompt: "A hummingbird over a book" }, {})) as {
    status: string
    url: string
    width: number
    height: number
    detail: string
  }
  assert.equal(result.status, "dry_run")
  assert.equal(result.url, placeholderImageUrl("A hummingbird over a book", "portrait"))
  assert.deepEqual([result.width, result.height], [1080, 1350])
  assert.match(result.detail, /nothing was generated/)
})

test("MEDIA_DRY_RUN=1 forces the placeholder even with a real generator", async () => {
  const previous = process.env.MEDIA_DRY_RUN
  process.env.MEDIA_DRY_RUN = "1"
  try {
    let called = false
    const tool = createMediaGenerateTool({
      generate: async () => {
        called = true
        return { url: "https://cdn.example/real.png", width: 1080, height: 1080 }
      },
    })
    const result = (await tool.run({ prompt: "Cover", aspectRatio: "square" }, {})) as {
      status: string
      url: string
    }
    assert.equal(called, false)
    assert.equal(result.status, "dry_run")
    assert.equal(result.url, placeholderImageUrl("Cover", "square"))
  } finally {
    if (previous === undefined) delete process.env.MEDIA_DRY_RUN
    else process.env.MEDIA_DRY_RUN = previous
  }
})

test("an injected generator is used when dry run is off", async () => {
  const previous = process.env.MEDIA_DRY_RUN
  delete process.env.MEDIA_DRY_RUN
  try {
    const tool = createMediaGenerateTool({
      generate: async (request) => ({
        url: `https://cdn.example/${request.aspectRatio}.png`,
        width: 100,
        height: 200,
      }),
    })
    const result = (await tool.run({ prompt: "Cover", aspectRatio: "landscape" }, {})) as {
      status: string
      url: string
      width: number
    }
    assert.equal(result.status, "generated")
    assert.equal(result.url, "https://cdn.example/landscape.png")
    assert.equal(result.width, 100)
  } finally {
    if (previous !== undefined) process.env.MEDIA_DRY_RUN = previous
  }
})

test("media.generate needs a prompt and defaults the shape to portrait", async () => {
  await assert.rejects(mediaGenerate.run({ prompt: "   " }, {}), (error: unknown) => {
    assert.ok(error instanceof ToolError)
    assert.equal(error.code, "invalid_input")
    return true
  })
  const result = (await mediaGenerate.run({ prompt: "Cover", aspectRatio: "banner" }, {})) as {
    aspectRatio: string
  }
  assert.equal(result.aspectRatio, "portrait")
})
