import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const html = await readFile(new URL('./static/index.html', import.meta.url), 'utf8');

test('日本語のページにアプリ名のタイトルと見出しがある', () => {
  assert.match(html, /<html\b[^>]*\blang=["']ja["']/i);
  assert.match(html, /<title>\s*ポモドーロタイマー\s*<\/title>/i);
  assert.match(html, /<h1\b[^>]*>\s*ポモドーロタイマー\s*<\/h1>/i);
});

test('初期画面に満杯のリングと操作・進捗欄を表示する', async () => {
  assert.match(html, /<output\b[^>]*>25:00<\/output>/);
  assert.match(html, /<circle\b[^>]*id="ring"[^>]*stroke-dashoffset="0"/);
  assert.match(html, /<button\b[^>]*>開始<\/button>/);
  assert.match(html, /<button\b[^>]*>リセット<\/button>/);
  assert.match(html, /<h2\b[^>]*>今日の進捗<\/h2>/);
  const stylesheet = html.match(/<link rel="stylesheet" href="(\/[^"]+)">/)[1];
  await readFile(new URL(`./static${stylesheet}`, import.meta.url));
});
