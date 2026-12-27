import { expect, test } from "@playwright/test";

// The browser holds the first frame until the marker is parsed. That only works
// while the marker follows the content in the same chunk of the streamed page.
for (const [path, content] of [
  ["/shop", "</article>"],
  ["/configure", "Your build"],
  ["/product/80mm-f28-standard", "Specifications"],
  ["/drops/raw-brass-80", "per customer"],
] as const) {
  test(`${path} holds the first paint until its content is parsed`, async ({ request }) => {
    const html = await (await request.get(path)).text();
    const hold = html.indexOf('rel="expect" href="#content-ready" blocking="render"');
    expect(hold).toBeGreaterThan(0);
    expect(hold).toBeLessThan(html.indexOf("</head>"));

    const marker = html.indexOf('<span id="content-ready"');
    const chunk = html.slice(html.lastIndexOf('<div hidden id="S:', marker), marker);
    expect(chunk).toContain(content);
    // Nothing but the command that reveals the chunk comes next.
    expect(html.slice(marker, marker + 200)).toContain('$RC("');
  });
}
