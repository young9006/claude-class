// ── Module imports ─────────────────────────────
const express = require('express');
const path = require('path');
const fs = require('fs');

// ── .env 로드 (dotenv 없이) ─────────────────────
// 이 폴더의 .env → 없으면 프로젝트 루트(../../.env) 순서로 읽는다.
// 이미 설정된 환경변수(Vercel 등)는 덮어쓰지 않는다.
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
loadEnv(path.join(__dirname, '.env'));
loadEnv(path.join(__dirname, '..', '..', '.env'));

// ── App init & config ──────────────────────────
const app = express();
const PORT = process.env.PORT || 3000;
const FAL_KEY = (process.env.FAL_KEY || process.env.FAL_API_ALL_KEY || '').trim();
const FAL_ENDPOINT = 'https://fal.run/google/nano-banana-3/edit';

// 스타일별 프롬프트 (index.html의 STYLES id와 일치)
const BASE_PROMPT =
  'Transform the person in this photo into a cute handmade clay figurine, 3D claymation style. ' +
  'Keep their identity, hairstyle, facial features, expression and outfit recognizable. ' +
  'Soft rounded shapes, visible fingerprint and sculpting texture on matte plasticine, ' +
  'slightly oversized head, studio product shot, soft diffused lighting, shallow depth of field. ' +
  'No text, no watermark.';

const STYLE_PROMPTS = {
  pastel: 'Pastel color palette (peach, pink, cream), smooth pastel gradient background.',
  vivid: 'Bright saturated toy colors, glossy vinyl-toy finish, warm yellow-orange background.',
  mint: 'Fresh mint and sky-blue palette, clean minimal photo studio backdrop.',
  night: 'Night party mood, deep indigo and purple background with soft neon rim light and tiny bokeh lights.',
};

// ── In-memory store ────────────────────────────
// 최근 생성 기록 (재시작 시 초기화)
let generations = [];
let nextId = 1;

// ── Middleware ─────────────────────────────────
app.use(express.json({ limit: '15mb' })); // 사진을 data URI로 받기 때문에 넉넉히
app.use(express.static(path.join(__dirname)));

// ── API routes ─────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ success: true, data: { falKeyLoaded: Boolean(FAL_KEY) } });
});

app.get('/api/generations', (_req, res) => {
  res.json({ success: true, data: generations });
});

app.post('/api/generate', async (req, res) => {
  try {
    const { image, styleId = 'pastel', intensity = 60 } = req.body || {};

    // 입력 검증
    if (typeof image !== 'string' || !/^data:image\/(png|jpe?g|webp);base64,/.test(image)) {
      return res.status(400).json({ success: false, message: 'image는 PNG/JPG/WEBP data URI여야 해요.' });
    }
    if (!STYLE_PROMPTS[styleId]) {
      return res.status(400).json({ success: false, message: '알 수 없는 스타일이에요.' });
    }
    const k = Math.min(100, Math.max(0, Number(intensity) || 0));
    if (!FAL_KEY) {
      return res.status(500).json({ success: false, message: '서버에 FAL API 키가 설정되지 않았어요 (.env 확인).' });
    }

    const strength =
      k < 34 ? 'Subtle clay look: stay close to the original proportions.'
      : k < 67 ? 'Balanced clay look with mildly exaggerated cute proportions.'
      : 'Strong chibi clay look: big head, small body, very chunky rounded forms.';

    const falRes = await fetch(FAL_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: `${BASE_PROMPT} ${STYLE_PROMPTS[styleId]} ${strength}`,
        image_urls: [image],
        num_images: 1,
        aspect_ratio: '1:1',
        output_format: 'png',
      }),
    });

    const body = await falRes.json().catch(() => ({}));
    if (!falRes.ok) {
      console.error('fal error', falRes.status, JSON.stringify(body).slice(0, 500));
      const status = falRes.status === 422 ? 400 : 502;
      return res.status(status).json({ success: false, message: `이미지 생성 서비스 오류 (${falRes.status})` });
    }

    const url = body?.images?.[0]?.url;
    if (!url) {
      return res.status(502).json({ success: false, message: '생성 결과에 이미지가 없어요. 다른 사진으로 시도해 주세요.' });
    }

    const item = { id: nextId++, url, styleId, intensity: k, createdAt: new Date().toISOString() };
    generations = [item, ...generations].slice(0, 50);
    res.status(201).json({ success: true, data: item });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: '이미지 생성 중 오류가 발생했어요.' });
  }
});

// ── SPA fallback (Express 5 문법) ───────────────
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ── Error handler ──────────────────────────────
app.use((err, _req, res, _next) => {
  console.error(err);
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, message: '사진 용량이 너무 커요.' });
  }
  res.status(500).json({ success: false, message: 'Internal server error' });
});

// ── Startup & export ───────────────────────────
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(FAL_KEY ? 'FAL API 키 로드됨' : '⚠️  FAL API 키 없음 (.env에 FAL_KEY 또는 FAL_API_ALL_KEY)');
  });
}
module.exports = app;
