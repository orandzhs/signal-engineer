// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

import { Game } from './game.js';
import { toast } from './ui.js';

function boot() {
  try {
    const game = new Game();
    window.__SIGNAL_ENGINEER__ = game;
    window.__EFIR__ = game; // kept for saved classroom demos & automated smoke checks
    game.boot();
    const loop = t => {
      try {
        game.frame(t);
      } catch (err) {
        if (!window.__EFIR_FRAME_ERR__) {
          window.__EFIR_FRAME_ERR__ = true;
          console.error(err);
          toast('Сбой кадра отрисовки — обнови страницу или начни смену заново (↺)', 'err');
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    const app = document.getElementById('app') || document.body;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:20px;display:flex;align-items:center;justify-content:center;background:#0e1319;border:1px solid #9ba5b3;border-radius:8px;color:#fff;padding:24px;text-align:center;z-index:999';
    box.innerHTML = `<div><h2>Не удалось запустить интерфейс</h2><p style="color:#aab6c2">Открой файл в актуальном Chrome / Edge / Firefox / Safari.</p><pre style="white-space:pre-wrap;color:#c9d3dd;font-size:11px">${String(err && err.message || err).replace(/[<>&]/g, '')}</pre></div>`;
    app.appendChild(box);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
