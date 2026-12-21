import { describe, expect, it } from "vitest"
import { extractDocumentArtifact, formatArtifactBytes, slugifyFilename } from "./index"

describe("slugifyFilename & formatArtifactBytes", () => {
  it("transliterates Vietnamese diacritics cleanly into ASCII-safe slugs", () => {
    expect(slugifyFilename("Kế hoạch Marketing 30 ngày — Sách WorkOptional", "md")).toBe(
      "ke-hoach-marketing-30-ngay-sach-workoptional.md",
    )
    expect(slugifyFilename("Định vị thương hiệu & Ý tưởng Landing Page", "html")).toBe(
      "dinh-vi-thuong-hieu-y-tuong-landing-page.html",
    )
    expect(slugifyFilename("   ", "md")).toBe("document.md")
  })

  it("formats artifact byte sizes cleanly", () => {
    expect(formatArtifactBytes(640)).toBe("640 B")
    expect(formatArtifactBytes(4300)).toBe("4.2 KB")
    expect(formatArtifactBytes(15360)).toBe("15 KB")
    expect(formatArtifactBytes(1_572_864)).toBe("1.5 MB")
  })
})

describe("extractDocumentArtifact", () => {
  it("returns null for short conversational replies and unstructured prose", () => {
    expect(extractDocumentArtifact("Sure! Let's focus on LinkedIn and newsletter growth this week.")).toBeNull()
    expect(
      extractDocumentArtifact(
        "# Quick note\n\nJust a short 200 character reply with one heading and no table or long body.",
      ),
    ).toBeNull()
    // Long plain prose without headings/structure stays inline
    expect(extractDocumentArtifact("This is plain prose without headings. ".repeat(40))).toBeNull()
  })

  it("detects long structured Markdown documents, extracts Vietnamese title, slug, and intro lead", () => {
    const plan = [
      "Mình đã lên xong kế hoạch triển khai chi tiết trong 30 ngày để ra mắt cuốn sách.",
      "",
      "# Kế hoạch Marketing 30 ngày — Sách **WorkOptional**",
      "",
      "## Tuần 1: Định vị & thông điệp cốt lõi",
      "- Xác định 3 nhóm độc giả mục tiêu chính và insight tài chính cá nhân.",
      "- Viết bộ câu chuyện mở đầu (origin story) cho LinkedIn và Facebook.",
      "- Thiết kế landing page thu thập waitlist kèm chương mẫu miễn phí.",
      "",
      "## Tuần 2: Phân phối nội dung đa kênh",
      "| Kênh | Tần suất | Mục tiêu |",
      "| --- | --- | --- |",
      "| LinkedIn | 4 bài/tuần | Xây uy tín chuyên gia |",
      "| Newsletter | 2 số/tuần | Chuyển đổi đặt trước |",
      "| Facebook | 5 bài/tuần | Tăng thảo luận cộng đồng |",
      "",
      "## Tuần 3–4: Đặt trước & Ra mắt chính thức",
      "Tập trung vào các buổi livestream chia sẻ case study thực tế, tổng hợp câu hỏi thường gặp, gửi chuỗi email nhắc đặt sớm 72h trước giờ mở bán, và phối hợp với các đối tác cộng đồng để khuếch đại độ phủ trong tuần đầu tiên ra mắt. ".repeat(
        4,
      ),
    ].join("\n")

    const detected = extractDocumentArtifact(plan)
    expect(detected).not.toBeNull()
    expect(detected?.kind).toBe("md")
    expect(detected?.title).toBe("Kế hoạch Marketing 30 ngày — Sách WorkOptional")
    expect(detected?.filename).toBe("ke-hoach-marketing-30-ngay-sach-workoptional.md")
    expect(detected?.mime).toBe("text/markdown")
    expect(detected?.lead).toBe("Mình đã lên xong kế hoạch triển khai chi tiết trong 30 ngày để ra mắt cuốn sách.")
    expect(detected?.content).toBe(plan.trim())
    expect(detected?.sizeBytes).toBeGreaterThan(1100)
  })

  it("extracts a summary paragraph lead when document starts immediately with a heading", () => {
    const doc = [
      "# Q2 Launch Playbook",
      "",
      "This playbook aligns brand messaging, editorial calendar, and paid social tests for the Q2 campaign.",
      "",
      "## Messaging Pillars",
      "- Pillar 1: Financial freedom through intentional career choices and compounding savings habits.",
      "- Pillar 2: Practical step-by-step frameworks instead of generic hustle advice.",
      "- Pillar 3: Real reader stories showing tangible before-and-after results.",
      "- Pillar 4: Transparent numbers and checklists readers can apply in 15 minutes.",
      "- Pillar 5: Community Q&A loops that turn readers into vocal advocates.",
      "",
      "## Execution Timeline",
      "Each week includes creative review checkpoints, audience feedback summaries, and conversion rate targets across landing pages, welcome sequences, and partner newsletters. ".repeat(
        4,
      ),
    ].join("\n")

    const detected = extractDocumentArtifact(doc)
    expect(detected?.kind).toBe("md")
    expect(detected?.title).toBe("Q2 Launch Playbook")
    expect(detected?.filename).toBe("q2-launch-playbook.md")
    expect(detected?.lead).toBe(
      "This playbook aligns brand messaging, editorial calendar, and paid social tests for the Q2 campaign.",
    )
  })

  it("detects complete fenced HTML deliverables and ignores tiny HTML snippets", () => {
    const smallSnippet = "Here is a button:\n```html\n<button class='cta'>Buy now</button>\n```"
    expect(extractDocumentArtifact(smallSnippet)).toBeNull()

    const htmlDoc = [
      "Here is a responsive landing hero draft you can preview right away:",
      "",
      "```html",
      "<!doctype html>",
      "<html lang=\"en\">",
      "<head><meta charset=\"utf-8\"><title>WorkOptional Launch Hero</title>",
      "<style>body{font-family:system-ui;margin:0;padding:40px;background:#faf9f7;color:#1c1f24}.hero{max-width:720px;margin:0 auto}</style>",
      "</head>",
      "<body><main class=\"hero\"><h1>Design a career you do not need to retire from</h1><p>Join 12,000 readers building optionality step by step with practical weekly playbooks.</p><a href=\"#waitlist\">Join the waitlist</a></main></body>",
      "</html>",
      "```",
    ].join("\n")

    const detected = extractDocumentArtifact(htmlDoc)
    expect(detected).not.toBeNull()
    expect(detected?.kind).toBe("html")
    expect(detected?.title).toBe("WorkOptional Launch Hero")
    expect(detected?.filename).toBe("workoptional-launch-hero.html")
    expect(detected?.mime).toBe("text/html")
    expect(detected?.lead).toBe("Here is a responsive landing hero draft you can preview right away:")
    expect(detected?.content).toContain("<!doctype html>")
  })
})
