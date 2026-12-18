import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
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

// 2026-12-10: when the unauthenticated GitHub API is out of quota (60 an hour per IP) the card used to show "—".
// Now it falls back to a dated number written into the HTML.
test('public repository count falls back to a dated number, never "—"', () => {
  const tag = html.match(/<strong id="public-repo-count"[^>]*>/u)?.[0] ?? '';
  assert.match(tag, /data-fallback="\d+"/u);
  assert.match(tag, /data-asof="\d{4}-\d{2}-\d{2}"/u);
  assert.match(script, /\.catch\(showFallback\)/u);
  assert.match(script, /'截至 ' \+ d/u);
  assert.doesNotMatch(script, /textContent = '—'/u);
});

// Motion is opt-in: the head script only turns it on when reduced motion is not requested, and turns it off again
// if script.js has not started within 2.5 s, so a blocked or broken script can never leave cards hidden.
test('motion switch respects reduced motion and has a failsafe', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(/matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\)/u.test(html), 'head script must check reduced motion');
  assert.ok(/classList\.remove\('js-motion'\)/u.test(html), 'head script must have the 2.5 s failsafe');
  assert.match(script, /window\.__siteAlive = true/u);
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /transition: none !important; animation: none !important;/u);
  // anything hidden for a reveal must be scoped under .js-motion. The cat's own pieces (.cat…) are exempt:
  // its bubble and pop-out are reactions that only appear when clicked, not page content.
  let rules = css; // drop @keyframes blocks: their 0%/100% steps are not selectors
  for (let i = rules.indexOf('@keyframes'); i >= 0; i = rules.indexOf('@keyframes')) {
    let depth = 0, j = rules.indexOf('{', i);
    for (; j < rules.length; j++) {
      if (rules[j] === '{') depth++;
      else if (rules[j] === '}' && --depth === 0) break;
    }
    rules = rules.slice(0, i) + rules.slice(j + 1);
  }
  for (const m of rules.matchAll(/^([^{}\n]+)\{[^}]*opacity:\s*0[;\s]/gmu)) {
    const sel = m[1].trim();
    if (sel.split(',').every((x) => /^\.cat[\s.\[:-]/u.test(x.trim()))) continue;
    assert.match(sel, /\.js-motion/u, `"${sel}" hides content without the .js-motion switch`);
  }
});

test('CSS and JS carry a cache-busting version', () => {
  assert.match(html, /href="style\.css\?v=\d{8}[a-z]?"/u);
  assert.match(html, /src="script\.js\?v=\d{8}[a-z]?"/u);
});

// 2026-12-10: the gym cat peeks in from the right edge of the screen.
test('the cat is on the page and can be clicked', () => {
  assert.match(html, /<div class="cat" id="cat"/u);
  assert.match(html, /<button class="cat-peek" type="button" aria-label="[^"]+"/u);
  for (const f of ['side.webp', 'side-sleep.webp', 'pop-lift.webp', 'pop-coffee.webp', 'pop-type.webp', 'pop-stretch.webp']) {
    assert.ok(existsSync(new URL(`../assets/cat/${f}`, import.meta.url)), `assets/cat/${f} missing`);
  }
  assert.match(script, /peek\.addEventListener\('click'/u);
});

test('the cat keeps Guangzhou hours and sleeps at night', () => {
  assert.match(script, /getUTCHours\(\) \+ 8\) % 24/u);
  assert.match(script, /if \(h < 7\) return 'sleep'/u);
  assert.match(script, /'data-state', m === 'sleep' \? 'sleep' : 'awake'/u);
});

// It must never cover anything clickable: at rest it only shows a strip narrower than the page padding plus the
// card border and padding (50.5 px on a computer, 38.5 px on a phone), and what pops out lets clicks through.
test('the cat stays out of the way of links', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const px = (re) => Number(css.match(re)?.[1]);
  assert.ok(px(/\.cat \{\s*--peek: (\d+)px/u) < 50.5, 'desktop peek must stay inside the page padding');
  assert.ok(px(/--peek: (\d+)px; --cat-h: 96px/u) < 38.5, 'phone peek must stay inside the page padding');
  for (const cls of ['cat-pop', 'cat-say', 'cat-z']) {
    const rule = css.match(new RegExp(`\\.${cls} \\{[^}]*\\}`, 'u'))?.[0] ?? '';
    assert.match(rule, /pointer-events: none/u, `.${cls} must let clicks through`);
  }
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /\.cat-z i \{ opacity: 0\.85; \}/u);
});

// 2026-12-10 addition: playground game covers drift past under the toy-shelf button; click one to play it.
test('the toy-shelf strip reads the live game list and has a fallback', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const strip = html.slice(html.indexOf('<div class="toy-drift"'), html.indexOf('</ul>', html.indexOf('<div class="toy-drift"')));
  const games = [...strip.matchAll(/<a href="(https:\/\/aliceljy\.github\.io\/playground\/[\w-]+\/)"[^>]*><img src="https:\/\/aliceljy\.github\.io\/playground\/covers\/([\w-]+)\.webp" alt="([^"]+)"/gu)];
  assert.ok(games.length >= 4, `fallback list has only ${games.length} games`);
  for (const [, href, cover] of games) assert.ok(href.endsWith(`/${cover}/`), `${href} does not match cover ${cover}`);
  assert.match(script, /section\[data-key="games"\] a\.card/u);       // live list = the games shelf of the playground home page
  assert.match(script, /return \{ list: fallback, source: 'fallback' \}/u); // any failure falls back to the list above
  assert.match(script, /if \(!motion \|\| typeof track\.animate !== 'function'/u); // reduced motion: no animation
  // static by default (reduced motion / no script): a still row you can scroll; only script-driven drifting clips it
  assert.match(css, /\.toy-drift \{[^}]*overflow-x: auto;/u);
  assert.match(css, /\.toy-drift\.is-drifting \{[^}]*overflow: hidden;/u);
});

// 2026-12-10: Alice wanted the old-school floating picture — one game cover drifts around the screen, bounces off
// the edges, click it to play. It must stay closable, never start without motion, and share the strip's game list.
test('the retro floating window is closable and only runs with motion', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.match(html, /<div class="flyer" id="flyer" hidden>/u);                       // no script → never shows
  assert.match(html, /<button class="flyer-close" type="button" aria-label="[^"]+">×<\/button>/u);
  assert.match(script, /if \(flyer && motion && !flyerClosed/u);                      // reduced motion → never starts
  assert.match(script, /sessionStorage\.setItem\('flyer-closed', '1'\)/u);            // closed stays closed this visit
  assert.match(script, /games\(\)\.then\(launch\)/u);                                 // same list as the strip
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /\.flyer \{ display: none !important; \}/u);
});

// 2026-12-18: /guangzhou/ is a forwardable reel of six Guangzhou-themed shorts, meant to be sent around in WeChat.
// Every clip and poster it points to must exist and stay small enough for a phone on mobile data, and the page
// must hold the same line as the homepage: no job-hunting words, no real name, no employer.
test('the Guangzhou reel page points at real, light files and keeps the privacy line', () => {
  const page = readFileSync(new URL('../guangzhou/index.html', import.meta.url), 'utf8');
  const refs = [...page.matchAll(/(?:src|poster)="((?:v|p)\/[^"]+)"/gu)].map((m) => m[1]);
  assert.equal(refs.filter((r) => r.startsWith('v/')).length, 6);
  assert.equal(refs.filter((r) => r.startsWith('p/')).length, 6);
  for (const ref of refs) {
    const file = new URL(`../guangzhou/${ref}`, import.meta.url);
    assert.ok(existsSync(file), `missing ${ref}`);
    if (ref.endsWith('.mp4')) assert.ok(readFileSync(file).length < 30 * 1024 * 1024, `${ref} is over 30 MB`);
  }
  for (const word of ['求职', '简历', '找工作', '应聘', '跳槽', '李菁雅', '文化发展集团']) {
    assert.ok(!page.includes(word), `page mentions ${word}`);
  }
  assert.match(page, /playsinline/u);
});
