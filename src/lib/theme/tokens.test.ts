import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync("public/design/tokens.css", "utf8");
function luminance(hex: string) {
  const channels = hex.match(/[\da-f]{2}/gi)!.map(v => parseInt(v, 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x,y) + .05) / (Math.min(x,y) + .05);
}
test("theme core text and action pairs meet AA", () => {
  for (const block of css.split(":root").slice(1).filter(block => block.includes("--fu-text-primary:"))) {
    const get = (name: string) => block.match(new RegExp("--fu-" + name + ":\\s*#([a-f0-9]{6})"))![1];
    assert.ok(contrast(get("text-primary"), get("bg-surface")) >= 4.5);
    assert.ok(contrast(get("text-secondary"), get("bg-surface")) >= 4.5);
    assert.ok(contrast(get("action-primary"), get("action-on-primary")) >= 4.5);
  }
});
test("all migrated CSS references have a root definition", () => {
  const defined = new Set([...css.matchAll(/(--fu-[\w-]+):/g)].map(m => m[1]));
  function visit(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (path.endsWith(".css")) {
        for (const match of readFileSync(path, "utf8").matchAll(/var\((--fu-(?:text|surface|border|effect)-[\da-f]+)\)/g))
          assert.ok(defined.has(match[1]), path + ": " + match[1]);
      }
    }
  }
  visit("src");
});

test("River keeps explicit component foreground and background pairs readable", () => {
  const river = css.split(':root[data-theme="river"]')[1];
  const colors = new Map([...river.matchAll(/(--fu-[\w-]+):\s*#([\da-f]{6});/g)].map(m => [m[1], m[2]]));
  const failures: string[] = [];
  function visit(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (path.endsWith(".module.css")) {
        for (const rule of readFileSync(path, "utf8").matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
          const foreground = rule[2].match(/(?:^|;)\s*color:\s*var\((--fu-[\w-]+)\)/)?.[1];
          const background = rule[2].match(/(?:^|;)\s*background(?:-color)?:\s*var\((--fu-[\w-]+)\)/)?.[1];
          const fg = foreground && colors.get(foreground);
          const bg = background && colors.get(background);
          if (fg && bg && contrast(fg, bg) < 4.5) failures.push(path + " " + rule[1].trim().slice(0, 60));
        }
      }
    }
  }
  visit("src");
  assert.deepEqual(failures, []);
});

test("primary component buttons retain contrast and theme identity", () => {
  for (const theme of ["light", "dark", "barbie", "synthwave", "river"]) {
    const root = css.split(":root").slice(1).find(block => block.includes("--fu-text-primary:") && (theme === "light" ? block.startsWith(" {") : block.startsWith(`[data-theme="${theme}"]`)));
    assert.ok(root, theme);
    const color = (token: string) => root.match(new RegExp("--fu-" + token + ":\\s*#([a-f0-9]{6})"))?.[1];
    const background = color("surface-415b49"), foreground = color("text-ffffff");
    assert.ok(background && foreground, theme);
    assert.ok(contrast(background, foreground) >= 4.5, theme);
    if (theme === "barbie") {
      const [red, green, blue] = background.match(/../g)!.map(channel => parseInt(channel, 16));
      assert.ok(red > green * 1.5 && blue > green, "Barbie primary must be pink");
    }
  }
});
