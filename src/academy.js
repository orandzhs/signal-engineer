// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Student training modal: menu → short lesson → self-check → one-click practice in the game.
import { TRAINING_MENU } from './training.js';
import { openModal, closeModal, toast, showCareer } from './ui.js';
import { escapeHtml, storage } from './utils.js';

function loadDone() { return storage.get('efir_training_v1', {}); }

export function launchPractice(game, lesson) {
  const p = lesson.practice || {};
  closeModal();
  if (p.mission === 'career') { showCareer(); return; }
  if (!p.mission) return;
  game.startMission(p.mission, { silent: false });
  const st = game.state;
  if (p.cat) st.antennaCat = p.cat;
  if (p.scenario) game.toggleScenario(p.scenario, { silent: true });
  if (p.caseIdx && st.missionId === 'm3') game.setupCase(p.caseIdx, { initial: true });
  if (p.stage && st.mission.tabs.some(t => t.id === p.stage)) game.setStage(p.stage);
  st.mapCardOpen = st.missionId === 'sandbox' || st.missionId === 'm2';
  if (st.missionId === 'sandbox') st.sandboxTab = 'antenna';
  game.recompute();
  game.renderAll();
  if (p.coach) game.say(p.coach);
  toast(`Практика: ${lesson.title}`, 'ok', p.label || 'Закрепи тему действием.');
}

export function showTraining(game, { focusLesson = null } = {}) {
  const done = loadDone();
  const lessons = TRAINING_MENU.sections.flatMap(s => s.lessons.map(l => ({ ...l, sectionTitle: s.title })));
  const completedCount = lessons.filter(l => done[l.id] && done[l.id].checked).length;
  const current = lessons.find(l => l.id === focusLesson) || lessons.find(l => !(done[l.id] && done[l.id].checked)) || lessons[0];

  const render = lesson => {
    const rec = done[lesson.id] || {};
    const checked = !!rec.checked;
    const menuHtml = TRAINING_MENU.sections.map(sec => `
      <div class="train-sec">
        <div class="train-sec-title">${escapeHtml(sec.title)}</div>
        ${sec.lessons.map(l => {
          const ok = done[l.id] && done[l.id].checked;
          return `<button type="button" class="train-item ${l.id === lesson.id ? 'active' : ''} ${ok ? 'done' : ''}" data-lesson="${l.id}">
            <span class="train-ck">${ok ? '✓' : '·'}</span>
            <span class="train-item-main"><b>${escapeHtml(l.title)}</b><small>${escapeHtml(l.tag)} · ~${l.minutes} мин</small></span>
          </button>`;
        }).join('')}
      </div>`).join('');

    const checkHtml = lesson.check ? `
      <div class="train-check">
        <div class="field-label">Проверь себя · 1 вопрос</div>
        <div class="train-q">${escapeHtml(lesson.check.q)}</div>
        <div class="train-opts">${lesson.check.options.map((o, i) => {
          let cls = '';
          if (checked) cls = i === lesson.check.answer ? 'right' : (i === rec.picked ? 'wrong' : '');
          return `<button type="button" class="train-opt ${cls}" data-opt="${i}" ${checked ? 'disabled' : ''}><span class="train-letter">${['А', 'Б', 'В'][i] || i + 1}</span>${escapeHtml(o)}</button>`;
        }).join('')}</div>
        ${checked ? `<div class="info-box ${rec.right ? 'ok' : 'warn'}" style="margin-bottom:0">${rec.right ? '<b>Верно!</b> ' : '<b>Почти. Правильный ответ подсвечен.</b> '}${escapeHtml(lesson.check.explain)}</div>` : ''}
      </div>` : '';

    openModal({
      title: TRAINING_MENU.title,
      sub: `${TRAINING_MENU.subtitle} · пройдено ${Object.values(done).filter(x => x && x.checked).length}/${lessons.length}`,
      wide: true,
      html: `<div class="train-layout">
        <aside class="train-menu" aria-label="Меню обучения">${menuHtml}</aside>
        <article class="train-lesson">
          <div class="train-tags"><span class="tag-chip">${escapeHtml(lesson.tag)}</span><span class="tag-chip">9–11 класс</span><span class="tag-chip mono">~${lesson.minutes} мин</span></div>
          <h3>${escapeHtml(lesson.title)}</h3>
          <p class="train-lead">${escapeHtml(lesson.summary)}</p>
          <ul class="train-points">${lesson.points.map(pt => `<li>${escapeHtml(pt)}</li>`).join('')}</ul>
          ${lesson.formula ? `<details class="train-formula"><summary>Для 10–11 класса: формула и числа</summary><div class="mono">${escapeHtml(lesson.formula)}</div></details>` : ''}
          ${checkHtml}
          <div class="train-actions">
            <button type="button" class="btn btn-accent" data-practice="1">▶ ${escapeHtml(lesson.practice ? lesson.practice.label : 'Закрепить в игре')}</button>
            ${lesson.practice && lesson.practice.mission !== 'career' ? '<button type="button" class="btn btn-ghost" data-career-link="1">▤ Кем это работа</button>' : ''}
          </div>
        </article>
      </div>`,
      actions: [{ label: 'Вернуться в игру', kind: 'btn-ghost', onClick: () => closeModal() }],
      onMount: back => {
        back.querySelectorAll('[data-lesson]').forEach(b => b.addEventListener('click', () => {
          const next = lessons.find(l => l.id === b.dataset.lesson);
          if (next) render(next);
        }));
        back.querySelectorAll('[data-opt]').forEach(b => b.addEventListener('click', () => {
          const picked = Number(b.dataset.opt);
          const right = picked === lesson.check.answer;
          const store = loadDone();
          store[lesson.id] = { checked: true, picked, right, ts: Date.now() };
          done[lesson.id] = store[lesson.id];
          storage.set('efir_training_v1', store);
          if (game) game.audio.blip(right ? 'ok' : 'warn');
          render(lesson);
        }));
        const pr = back.querySelector('[data-practice]');
        if (pr && game) pr.addEventListener('click', () => launchPractice(game, lesson));
        const cl = back.querySelector('[data-career-link]');
        if (cl) cl.addEventListener('click', () => showCareer());
      },
    });
  };

  if (current) render(current);
}
