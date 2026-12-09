import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const avatar = readFileSync(new URL('../assets/avatar.png', import.meta.url));

function openGraphContent(property) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(
    new RegExp(`<meta\\s+property="${escaped}"\\s+content="([^"]+)"\\s*/?>`),
  );
  return match?.[1];
}

test('Open Graph image dimensions match the PNG asset', () => {
  const width = avatar.readUInt32BE(16);
  const height = avatar.readUInt32BE(20);
  assert.equal(openGraphContent('og:image:width'), String(width));
  assert.equal(openGraphContent('og:image:height'), String(height));
  assert.equal(openGraphContent('og:image:type'), 'image/png');
  assert.ok(openGraphContent('og:image:alt'));
});

test('public repository count is loaded dynamically', () => {
  assert.match(html, /id="public-repo-count"[^>]*>—<\/strong>/u);
  assert.doesNotMatch(html, /43 个公开仓库/u);
  assert.match(script, /api\.github\.com\/users\/AliceLJY/u);
  assert.match(script, /users\/AliceLJY\/repos\?type=owner/u);
  assert.match(script, /!r\.fork/u);
});

test('theme restoration only runs in the early inline script', () => {
  assert.match(html, /localStorage\.getItem\('theme'\)/u);
  assert.doesNotMatch(script, /localStorage\.getItem\('theme'\)/u);
  assert.match(script, /localStorage\.setItem\('theme', next\)/u);
});

// On phones (max-width: 680px) the cards are re-ordered with `order`. A card with no order gets 0 and jumps
// above the profile card (2026-12-09: the new videos card did exactly that). Every direct child of <main> must
// have an order rule inside that breakpoint.
test('every main card has a phone order', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const start = css.indexOf('@media (max-width: 680px) {\n'); // the multi-line phone block, not the one-liners
  assert.ok(start >= 0, 'phone breakpoint block not found');
  let depth = 0, end = start;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) { end = i; break; }
  }
  const phone = css.slice(start, end);
  const ordered = new Set([...phone.matchAll(/\.([a-z][\w-]*)\s*\{[^}]*\border\s*:/g)].map((m) => m[1]));
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const cards = [...main.matchAll(/\n {4}<(?:section|aside|div)\s+class="([^"]+)"/g)].map((m) => m[1].split(/\s+/));
  assert.ok(cards.length >= 5, `found only ${cards.length} cards`);
  for (const classes of cards) {
    assert.ok(classes.some((c) => ordered.has(c)), `card "${classes.join(' ')}" has no order in the phone breakpoint`);
  }
});
