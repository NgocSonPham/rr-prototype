import { describe, expect, it } from "vitest"
import { cleanReferrer, cleanSessionInfo, cleanText, cleanTimeZone, parseUserAgent, readSessionInfo, referrerLabel, sessionRows } from "./session-info"

const UA = {
  chromeMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  safariIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  chromeIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  edgeWindows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  firefoxLinux: "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  samsungAndroid: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  androidTablet: "Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
  facebook: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.45.110;FBBV/123]",
}

describe("parseUserAgent", () => {
  it("names the browser, OS and device type", () => {
    expect(parseUserAgent(UA.chromeMac)).toEqual({ browser: "Chrome", os: "macOS", device: "Desktop" })
    expect(parseUserAgent(UA.safariIphone)).toEqual({ browser: "Safari", os: "iOS", device: "Mobile" })
    expect(parseUserAgent(UA.chromeIphone)).toEqual({ browser: "Chrome", os: "iOS", device: "Mobile" })
    expect(parseUserAgent(UA.edgeWindows)).toEqual({ browser: "Edge", os: "Windows", device: "Desktop" })
    expect(parseUserAgent(UA.firefoxLinux)).toEqual({ browser: "Firefox", os: "Linux", device: "Desktop" })
    expect(parseUserAgent(UA.samsungAndroid)).toEqual({ browser: "Samsung Internet", os: "Android", device: "Mobile" })
    expect(parseUserAgent(UA.androidTablet)).toEqual({ browser: "Chrome", os: "Android", device: "Tablet" })
    expect(parseUserAgent(UA.ipad)).toEqual({ browser: "Safari", os: "iOS", device: "Tablet" })
    expect(parseUserAgent(UA.facebook)).toEqual({ browser: "Facebook app", os: "iOS", device: "Mobile" })
  })

  it("leaves out what it cannot tell", () => {
    expect(parseUserAgent("curl/8.5.0")).toEqual({})
    expect(parseUserAgent("")).toEqual({})
    expect(parseUserAgent(undefined)).toEqual({})
  })
})

describe("cleaning visitor input", () => {
  it("keeps plain text only, length-limited", () => {
    expect(cleanText("  spring\u0000 ‮sale\n ", 100)).toBe("spring sale")
    expect(cleanText("x".repeat(500), 100)).toHaveLength(100)
    expect(cleanText("   ", 100)).toBeUndefined()
    expect(cleanText(42, 100)).toBeUndefined()
  })

  it("keeps a referrer's origin and path, never its query or credentials", () => {
    expect(cleanReferrer("https://www.google.com/search?q=private#x")).toBe("https://www.google.com/search")
    expect(cleanReferrer("https://user:pw@example.com/a")).toBeUndefined()
    expect(cleanReferrer("javascript:alert(1)")).toBeUndefined()
    expect(cleanReferrer("not a url")).toBeUndefined()
    expect(cleanReferrer(`https://example.com/${"a".repeat(600)}`)).toHaveLength(300)
    expect(referrerLabel("https://www.facebook.com/")).toBe("facebook.com")
    expect(referrerLabel("https://l.facebook.com/l.php")).toBe("l.facebook.com/l.php")
  })

  it("accepts only real time zones", () => {
    expect(cleanTimeZone("Asia/Ho_Chi_Minh")).toBe("Asia/Ho_Chi_Minh")
    expect(cleanTimeZone("Mars/Olympus")).toBeUndefined()
    expect(cleanTimeZone("<script>")).toBeUndefined()
  })

  it("builds the session from the widget's visit and the request, geo only when trusted", () => {
    const headers = new Headers({
      "user-agent": UA.safariIphone,
      "x-vercel-ip-country": "VN",
      "x-vercel-ip-country-region": "SG",
      "x-vercel-ip-city": "Ho%20Chi%20Minh%20City",
      "x-vercel-ip-timezone": "Asia/Ho_Chi_Minh",
      "x-vercel-forwarded-for": "203.0.113.9",
    })
    const visit = {
      referrer: "https://l.facebook.com/l.php?u=secret", utmSource: "facebook", utmMedium: "cpc", utmCampaign: "launch",
      language: "vi-VN", timeZone: "Asia/Ho_Chi_Minh", extra: "dropped",
    }
    const trusted = cleanSessionInfo(visit, headers, true)
    expect(trusted).toEqual({
      referrer: "https://l.facebook.com/l.php", utmSource: "facebook", utmMedium: "cpc", utmCampaign: "launch",
      country: "VN", region: "SG", city: "Ho Chi Minh City", geoTimeZone: "Asia/Ho_Chi_Minh",
      browser: "Safari", os: "iOS", device: "Mobile", language: "vi-VN", timeZone: "Asia/Ho_Chi_Minh",
    })
    // The IP address is never part of the session.
    expect(JSON.stringify(trusted)).not.toContain("203.0.113.9")
    // Off Vercel a client could send these headers itself: no location.
    const local = cleanSessionInfo(visit, headers, false)
    expect(local).not.toHaveProperty("country")
    expect(local).not.toHaveProperty("city")
  })

  it("drops malformed values and returns nothing for an empty session", () => {
    const headers = new Headers({ "x-vercel-ip-country": "Vietnam", "x-vercel-ip-city": "%E0%A4%A", "x-vercel-ip-timezone": "nope" })
    expect(cleanSessionInfo({ referrer: "ftp://x", language: "<b>", timeZone: 3 }, headers, true)).toBeUndefined()
    expect(cleanSessionInfo("text", new Headers(), true)).toBeUndefined()
    expect(cleanSessionInfo(null, new Headers({ "user-agent": UA.chromeMac }), false)).toEqual({ browser: "Chrome", os: "macOS", device: "Desktop" })
  })

  it("reads back only known keys", () => {
    expect(readSessionInfo({ device: "Phone", browser: "Chrome", city: "x".repeat(300), country: "vn" }))
      .toEqual({ browser: "Chrome", city: "x".repeat(100) })
    expect(readSessionInfo("x")).toBeUndefined()
    expect(readSessionInfo({})).toBeUndefined()
  })
})

describe("sessionRows", () => {
  const now = Date.parse("2026-12-14T03:05:00Z")

  it("shows every row of a recorded session, local time when the time zone is known", () => {
    const rows = sessionRows("/bang-gia", {
      referrer: "https://www.google.com/search", utmSource: "google", utmCampaign: "launch",
      city: "Ho Chi Minh City", region: "SG", country: "VN", timeZone: "Asia/Ho_Chi_Minh",
      browser: "Safari", os: "iOS", device: "Mobile", language: "vi-VN",
    }, now)
    expect(rows).toEqual([
      { label: "Started on", value: "/bang-gia", unknown: false },
      { label: "Came from", value: "google.com/search", detail: "UTM: google · launch" },
      { label: "Location", value: "Ho Chi Minh City, SG, Vietnam", unknown: false, detail: "Local time 10:05 (Asia/Ho_Chi_Minh)" },
      { label: "Device", value: "Safari · iOS · Mobile", unknown: false },
      { label: "Language", value: "Vietnamese (Vietnam)", unknown: false },
    ])
  })

  it("says Direct without a referrer and Unknown without geo headers", () => {
    const rows = sessionRows("/", { browser: "Chrome", os: "macOS", device: "Desktop", timeZone: "Europe/Berlin" }, now)
    expect(rows.find((r) => r.label === "Came from")?.value).toBe("Direct")
    expect(rows.find((r) => r.label === "Location")).toEqual({ label: "Location", value: "Unknown", unknown: true, detail: "Local time 04:05 (Europe/Berlin)" })
    expect(rows.find((r) => r.label === "Language")).toMatchObject({ value: "Unknown", unknown: true })
  })

  it("shows only the landing page for a chat from before sessions were recorded", () => {
    expect(sessionRows("/book", undefined, now)).toEqual([{ label: "Started on", value: "/book", unknown: false }])
    expect(sessionRows("", undefined, now)).toEqual([{ label: "Started on", value: "Unknown", unknown: true }])
  })
})
