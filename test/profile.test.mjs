import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  shortHash,
  createRng,
} from '../profile/lib/metrics.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CARDS_DIR = path.join(ROOT_DIR, 'profile', 'cards');
const README_PATH = path.join(ROOT_DIR, 'README.md');
const CONFIG_PATH = path.join(ROOT_DIR, 'profile', 'config.json');

const CARD_IDS = [
  'hero',
  'about',
  'stats',
  'projects-header',
  'project-parti-odasi',
  'project-alacran-tweaking-tool',
  'project-alacran-claude-gpt-gemini',
  'project-gelisiyorum',
  'link-portfolyo',
  'link-youtube',
  'link-instagram',
  'link-kick',
  'footer',
];

const PROJECT_CARD_IDS = [
  'project-parti-odasi',
  'project-alacran-tweaking-tool',
  'project-alacran-claude-gpt-gemini',
  'project-gelisiyorum',
];

const THEMES = ['light', 'dark'];
const MAX_SVG_BYTES = 400 * 1024;
const ALLOWED_EXTERNAL_URLS = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
]);

const EMOJI_RE = /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)/u;
const EM_DASH = '\u2014';
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;

function cardPath(id, theme) {
  return path.join(CARDS_DIR, `${id}-${theme}.svg`);
}

function readCard(id, theme) {
  return fs.readFileSync(cardPath(id, theme), 'utf8');
}

function getSvgDimensions(svg, label) {
  const openTagMatch = svg.match(/<svg\b([^>]*)>/i);
  assert.ok(openTagMatch, `${label}: <svg> açılış etiketi bulunamadı`);
  const attrs = openTagMatch[1];

  const widthMatch = attrs.match(/\bwidth\s*=\s*["']([^"']+)["']/i);
  const heightMatch = attrs.match(/\bheight\s*=\s*["']([^"']+)["']/i);
  const viewBoxMatch = attrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);

  let width = widthMatch && !widthMatch[1].includes('%') ? Number.parseFloat(widthMatch[1]) : NaN;
  let height = heightMatch && !heightMatch[1].includes('%') ? Number.parseFloat(heightMatch[1]) : NaN;

  if (viewBoxMatch) {
    const parts = viewBoxMatch[1].trim().split(/[\s,]+/).map(Number);
    assert.equal(parts.length, 4, `${label}: viewBox 4 sayısal değer içermeli`);
    assert.ok(parts.every(Number.isFinite), `${label}: viewBox değerleri geçerli sayı olmalı`);
    if (!Number.isFinite(width)) width = parts[2];
    if (!Number.isFinite(height)) height = parts[3];
  }

  assert.ok(Number.isFinite(width) && width > 0, `${label}: geçerli width bulunamadı`);
  assert.ok(Number.isFinite(height) && height > 0, `${label}: geçerli height bulunamadı`);
  return { width, height };
}

function assertWellFormedXml(xml, label) {
  const source = xml.replace(/^\uFEFF/, '').trim();
  assert.ok(source.length > 0, `${label}: dosya boş`);
  assert.ok(/^(?:<\?xml[\s\S]*?\?>\s*)?<svg\b/i.test(source), `${label}: <svg> kök etiketi ile başlamalı`);
  assert.ok(/<\/svg>\s*$/i.test(source), `${label}: </svg> etiketi ile bitmeli`);

  // Check unclosed CDATA or comments before stripping
  let withoutCdata = '';
  let idx = 0;
  while (idx < source.length) {
    const cdataStart = source.indexOf('<![CDATA[', idx);
    if (cdataStart === -1) {
      withoutCdata += source.slice(idx);
      break;
    }
    withoutCdata += source.slice(idx, cdataStart);
    const cdataEnd = source.indexOf(']]>', cdataStart + 9);
    assert.notEqual(cdataEnd, -1, `${label}: kapanmamış CDATA bloğu`);
    idx = cdataEnd + 3;
  }

  let withoutComments = '';
  idx = 0;
  while (idx < withoutCdata.length) {
    const commentStart = withoutCdata.indexOf('<!--', idx);
    if (commentStart === -1) {
      withoutComments += withoutCdata.slice(idx);
      break;
    }
    withoutComments += withoutCdata.slice(idx, commentStart);
    const commentEnd = withoutCdata.indexOf('-->', commentStart + 4);
    assert.notEqual(commentEnd, -1, `${label}: kapanmamış XML yorumu`);
    const body = withoutCdata.slice(commentStart + 4, commentEnd);
    assert.ok(!body.includes('--'), `${label}: XML yorumu içinde "--" olamaz`);
    idx = commentEnd + 3;
  }

  // Validate XML entities outside comments and CDATA
  const badEntity = withoutComments.match(
    /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)[^\s<]{0,20}/,
  );
  assert.equal(badEntity, null, `${label}: geçersiz XML entity bulundu: ${badEntity?.[0]}`);

  // Strip XML declaration / processing instructions
  const body = withoutComments.replace(/<\?[\s\S]*?\?>/g, '').trim();

  // Validate every tag and maintain tag stack
  const tagRe =
    /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g;

  const stack = [];
  let rootCount = 0;
  let lastIndex = 0;
  let match;

  while ((match = tagRe.exec(body)) !== null) {
    const textBetween = body.slice(lastIndex, match.index);
    assert.ok(
      !textBetween.includes('<'),
      `${label}: hatalı veya kapanmamış etiket başlangıcı: "${textBetween.trim().slice(0, 60)}"`,
    );
    lastIndex = tagRe.lastIndex;

    const [, closingSlash, tagName, , selfClosingSlash] = match;
    if (closingSlash && selfClosingSlash) {
      assert.fail(`${label}: geçersiz etiket biçimi: </${tagName}/>`);
    }

    if (closingSlash) {
      assert.ok(stack.length > 0, `${label}: beklenmeyen kapanış etiketi </${tagName}>`);
      const expected = stack.pop();
      assert.equal(
        tagName,
        expected,
        `${label}: etiket uyumsuzluğu (beklenen </${expected}>, bulunan </${tagName}>)`,
      );
    } else {
      if (stack.length === 0) rootCount += 1;
      if (!selfClosingSlash) {
        stack.push(tagName);
      }
    }
  }

  const trailing = body.slice(lastIndex);
  assert.ok(
    !trailing.includes('<'),
    `${label}: dosya sonunda hatalı etiket parçası: "${trailing.trim().slice(0, 60)}"`,
  );
  assert.equal(stack.length, 0, `${label}: kapanmamış etiketler var: ${stack.join(', ')}`);
  assert.equal(rootCount, 1, `${label}: tam olarak 1 kök element olmalı`);
}

describe('shortHash ve createRng', () => {
  it('shortHash deterministik 7 haneli küçük harfli hex string döner', () => {
    const inputs = ['alacran-8', '', 'hero-dark', 'Türkçe ğüşiöç', 'parti-odasi'];
    for (const input of inputs) {
      const h1 = shortHash(input);
      const h2 = shortHash(input);
      assert.equal(h1, h2);
      assert.match(h1, /^[0-9a-f]{7}$/);
    }
    assert.notEqual(shortHash('light'), shortHash('dark'));
    assert.notEqual(shortHash('a'), shortHash('b'));
  });

  it('createRng deterministik ve [0, 1) aralığında değerler üretir', () => {
    const sample = (seed) => {
      const rng = createRng(seed);
      assert.equal(typeof rng, 'function');
      return Array.from({ length: 100 }, () => rng());
    };

    const numSeqA1 = sample(42);
    const numSeqA2 = sample(42);
    assert.deepEqual(numSeqA1, numSeqA2);
    for (const value of numSeqA1) {
      assert.equal(typeof value, 'number');
      assert.ok(Number.isFinite(value));
      assert.ok(value >= 0 && value < 1, `değer [0,1) aralığında olmalı, gelen: ${value}`);
    }
    assert.ok(new Set(numSeqA1).size > 50, 'RNG sabit değer üretmemeli');

    const strSeqA1 = sample('alacran-seed-a');
    const strSeqA2 = sample('alacran-seed-a');
    assert.deepEqual(strSeqA1, strSeqA2);
    for (const value of strSeqA1) {
      assert.ok(value >= 0 && value < 1);
    }

    const numDiff = JSON.stringify(numSeqA1) !== JSON.stringify(sample(1337));
    const strDiff = JSON.stringify(strSeqA1) !== JSON.stringify(sample('alacran-seed-b'));
    assert.ok(numDiff || strDiff, 'farklı tohumlar farklı diziler üretmeli');
  });
});

describe('Üretilen SVG kartları (profile/cards/*.svg)', () => {
  it('kontrattaki 13 kartın hem light hem dark dosyaları mevcut', () => {
    for (const id of CARD_IDS) {
      for (const theme of THEMES) {
        const file = cardPath(id, theme);
        assert.ok(fs.existsSync(file), `Eksik SVG dosyası: ${path.relative(ROOT_DIR, file)}`);
      }
    }
  });

  it('her SVG dosyası iyi biçimli XML, <400 KB, güvenli ve yerel kaynaklı', () => {
    for (const id of CARD_IDS) {
      for (const theme of THEMES) {
        const file = cardPath(id, theme);
        const label = `${id}-${theme}.svg`;
        const stats = fs.statSync(file);
        assert.ok(stats.size > 0, `${label}: dosya boş`);
        assert.ok(
          stats.size < MAX_SVG_BYTES,
          `${label}: boyut ${stats.size} bayt (< ${MAX_SVG_BYTES} olmalı)`,
        );

        const svg = fs.readFileSync(file, 'utf8');
        assertWellFormedXml(svg, label);

        // JS izi olmamalı (data URI içindeki base64 yığınlarını yanlış pozitif için temizle)
        const svgWithoutDataUris = svg.replace(/data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, '');
        assert.ok(!/<script\b/i.test(svgWithoutDataUris), `${label}: <script etiketi yasak`);
        assert.ok(!/\bon[a-z]+\s*=/i.test(svgWithoutDataUris), `${label}: inline JS event handler yasak`);
        assert.ok(!/javascript\s*:/i.test(svgWithoutDataUris), `${label}: javascript: URI yasak`);

        // Dış kaynak URL'si olmamalı (SVG/XLink namespace'leri hariç)
        const urls = svg.match(/https?:\/\/[^\s"'<>()]+/gi) ?? [];
        const disallowed = urls.filter((url) => !ALLOWED_EXTERNAL_URLS.has(url));
        assert.deepEqual(
          disallowed,
          [],
          `${label}: izin verilmeyen dış URL bulundu: ${disallowed.join(', ')}`,
        );

        // Gömülü base64 JetBrains Mono fontu
        assert.ok(/@font-face\b/i.test(svg), `${label}: @font-face kuralı eksik`);
        assert.ok(/JetBrains Mono/i.test(svg), `${label}: JetBrains Mono font tanımı eksik`);
        assert.ok(
          /data:(?:font\/[a-z0-9.+-]+|application\/(?:x-)?font-[a-z0-9.+-]+);base64,[A-Za-z0-9+/=]{100,}/i.test(
            svg,
          ),
          `${label}: gömülü base64 font verisi eksik`,
        );

        // prefers-reduced-motion kuralı
        assert.ok(
          /prefers-reduced-motion\s*:\s*reduce/i.test(svg),
          `${label}: prefers-reduced-motion: reduce kuralı eksik`,
        );

        // Emoji ve em-dash yasak
        assert.ok(!EMOJI_RE.test(svg), `${label}: emoji karakteri yasak`);
        assert.ok(!svg.includes(EM_DASH), `${label}: em-dash (—) karakteri yasak`);
      }
    }
  });

  it('kart boyut kuralları sağlanır (hero 1280x420, stats 1280 genişlikte, 4 proje kartı eşit yükseklikte)', () => {
    for (const theme of THEMES) {
      const heroDims = getSvgDimensions(readCard('hero', theme), `hero-${theme}.svg`);
      assert.equal(heroDims.width, 1280, `hero-${theme}.svg genişliği 1280 olmalı`);
      assert.equal(heroDims.height, 420, `hero-${theme}.svg yüksekliği 420 olmalı`);

      const statsDims = getSvgDimensions(readCard('stats', theme), `stats-${theme}.svg`);
      assert.equal(statsDims.width, 1280, `stats-${theme}.svg genişliği 1280 olmalı`);

      const projectHeights = PROJECT_CARD_IDS.map((id) => ({
        id,
        height: getSvgDimensions(readCard(id, theme), `${id}-${theme}.svg`).height,
      }));
      const expectedHeight = projectHeights[0].height;
      for (const entry of projectHeights) {
        assert.equal(
          entry.height,
          expectedHeight,
          `${entry.id}-${theme}.svg yüksekliği (${entry.height}) diğer proje kartlarıyla (${expectedHeight}) eşit olmalı`,
        );
      }
    }
  });
});

describe('README.md ve profile/config.json doğrulaması', () => {
  it('profile/config.json geçerli JSON olup e-posta, emoji ve em-dash içermez', () => {
    assert.ok(fs.existsSync(CONFIG_PATH), 'profile/config.json bulunamadı');
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    assert.ok(parsed && typeof parsed === 'object', 'profile/config.json nesne olmalı');

    assert.ok(!EMAIL_RE.test(raw), 'profile/config.json e-posta adresi içermemeli');
    assert.ok(!/mailto:/i.test(raw), 'profile/config.json mailto: içermemeli');
    assert.ok(!EMOJI_RE.test(raw), 'profile/config.json emoji içermemeli');
    assert.ok(!raw.includes(EM_DASH), 'profile/config.json em-dash (—) içermemeli');
  });

  it('README.md e-posta, emoji ve em-dash içermez; tüm kartlar <picture> ve prefers-color-scheme ile bağlıdır', () => {
    assert.ok(fs.existsSync(README_PATH), 'README.md bulunamadı');
    const readme = fs.readFileSync(README_PATH, 'utf8');

    assert.ok(!EMAIL_RE.test(readme), 'README.md e-posta adresi içermemeli');
    assert.ok(!/mailto:/i.test(readme), 'README.md mailto: içermemeli');
    assert.ok(!EMOJI_RE.test(readme), 'README.md emoji içermemeli');
    assert.ok(!readme.includes(EM_DASH), 'README.md em-dash (—) içermemeli');

    const pictures = [...readme.matchAll(/<picture\b[^>]*>[\s\S]*?<\/picture>/gi)].map(
      (m) => m[0],
    );
    assert.ok(
      pictures.length >= CARD_IDS.length,
      `README.md en az ${CARD_IDS.length} <picture> bloğu içermeli (bulunan: ${pictures.length})`,
    );

    const allAlts = [];

    for (const id of CARD_IDS) {
      const darkRef = `profile/cards/${id}-dark.svg`;
      const lightRef = `profile/cards/${id}-light.svg`;
      const block = pictures.find((p) => p.includes(darkRef) && p.includes(lightRef));
      assert.ok(
        block,
        `README.md içinde ${id} kartı için hem dark hem light referanslı <picture> bloğu bulunamadı`,
      );
      assert.ok(
        /prefers-color-scheme\s*:\s*dark/i.test(block),
        `${id}: <picture> bloğunda prefers-color-scheme: dark eksik`,
      );
      assert.ok(
        /prefers-color-scheme\s*:\s*light/i.test(block),
        `${id}: <picture> bloğunda prefers-color-scheme: light eksik`,
      );

      const imgMatch = block.match(/<img\b[^>]*>/i);
      assert.ok(imgMatch, `${id}: <picture> bloğunda <img> etiketi eksik`);
      const altMatch = imgMatch[0].match(/\balt\s*=\s*["']([^"']+)["']/i);
      assert.ok(altMatch && altMatch[1].trim().length >= 3, `${id}: anlamlı Türkçe alt metni eksik`);
      allAlts.push(altMatch[1].trim());
    }

    const joinedAlts = allAlts.join(' ');
    assert.ok(
      /[çğıöşüÇĞİÖŞÜ]|\b(?:profil|hakkında|istatistik|diller|projeler|seri|katkı|portfolyo)\b/i.test(
        joinedAlts,
      ),
      'README.md kart alt metinleri Türkçe olmalı',
    );
  });
});
