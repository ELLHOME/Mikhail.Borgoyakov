const BODY = {
  weightKg: ['Вес', 'кг'], waist: ['Талия', 'см'], hips: ['Бёдра', 'см'], chest: ['Грудь', 'см'],
};
const FOOD = {
  kcal: ['Калории', 'ккал'], protein: ['Белки', 'г'], fat: ['Жиры', 'г'],
  carbs: ['Углеводы', 'г'], water: ['Вода', 'мл'],
};
const $ = (id) => document.getElementById(id);
const number = (v) => v.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
const dateLabel = (key) => key.slice(8) + '.' + key.slice(5, 7);
const validDate = (key) => /^\d{4}-\d{2}-\d{2}$/.test(key) && shiftDateKey(key, 0) === key;

export function getLocalDateKey(d = new Date()) {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
}

export function shiftDateKey(dateKey, deltaDays) {
  const parts = String(dateKey || '').split('-').map(Number);
  const base = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0) : new Date();
  base.setDate(base.getDate() + deltaDays);
  return getLocalDateKey(base);
}

export function dailyTotals(meals) {
  const totals = {};
  for (const key of ['kcal', 'protein', 'fat', 'carbs', 'fiber']) {
    const scale = key === 'kcal' ? 1 : 10;
    const sum = meals.reduce((n, m) => n + (Number(m.totals?.[key]) || 0), 0);
    totals[key] = Math.round(sum * scale) / scale;
  }
  return totals;
}

function cleanSize(entry) {
  const result = {};
  for (const key of Object.keys(BODY)) {
    const val = Number(entry?.[key]);
    if (key === 'weightKg' ? val >= 35 && val <= 220 : val >= 1 && val <= 300) {
      result[key] = Math.round(val * 10) / 10;
    }
  }
  return result;
}

function measurementDates(sizes) {
  return Object.keys(sizes).filter((d) => validDate(d) && Object.keys(cleanSize(sizes[d])).length).sort().reverse();
}

// One record per local day. Editing a past day must not displace a newer weight.
export function changeSize(profile, diary, date, entry) {
  const sizes = { ...diary.sizes };
  const clean = cleanSize(entry);
  if (Object.keys(clean).length) sizes[date] = clean;
  else delete sizes[date];
  const next = { ...diary, sizes };
  const last = measurementDates(sizes).find((d) => cleanSize(sizes[d]).weightKg);
  let weightKg = profile.weightKg;
  if (last) {
    next.originalWeight = diary.originalWeight ?? weightKg;
    weightKg = cleanSize(sizes[last]).weightKg;
  } else if (diary.originalWeight != null) {
    weightKg = diary.originalWeight;
    delete next.originalWeight;
  }
  return { profile: { ...profile, weightKg }, diary: next };
}

export function reportDays(state, period, today = getLocalDateKey()) {
  return Array.from({ length: period }, (_, i) => {
    const date = shiftDateKey(today, i + 1 - period);
    const meals = state.meals.filter((m) => m.dateKey === date);
    const food = meals.length ? dailyTotals(meals) : {};
    const water = Number(state.waterByDate[date]);
    if (water > 0) food.water = water;
    return { date, ...food, ...cleanSize(state.diary.sizes?.[date]) };
  });
}

export function seriesStats(days, metric) {
  const values = days.map((d) => d[metric]).filter(Number.isFinite);
  const last = values.at(-1);
  const scale = ['kcal', 'water'].includes(metric) ? 1 : 10;
  return {
    count: values.length,
    last,
    delta: values.length > 1 ? Math.round((last - values[0]) * 10) / 10 : null,
    mean: values.length ? Math.round(values.reduce((a, b) => a + b, 0) * scale / values.length) / scale : null,
  };
}

function statsRows(days, fields, selected) {
  const body = fields === BODY;
  const rows = Object.entries(fields).map(([key, [title, unit]]) => {
    const { last, delta, mean } = seriesStats(days, key);
    const value = body ? last : mean;
    const change = delta == null ? '—' : (delta > 0 ? '+' : '') + number(delta);
    return `<button type="button" class="report-row" data-series="${key}" aria-pressed="${selected === key}">
      <span>${title}</span><b>${value == null ? '—' : number(value) + ' ' + unit}</b>
      ${body ? `<span>${change}</span>` : ''}
    </button>`;
  }).join('');
  return `<div class="report-row report-labels"><span>Показатель</span>
    ${body ? '<span>Последний</span><span>Разница</span>' : '<span>В среднем</span>'}</div>${rows}`;
}

// Use calendar positions on both plots, including days without a diary entry.
function trend(days, key, fields) {
  const body = fields === BODY;
  const [name, unit] = fields[key];
  const entries = days.filter((d) => d[key] != null);
  const title = `${name}, ${unit}`;
  if (!entries.length) return `<h3>${title}</h3><div class="report-empty">${body
    ? 'За этот период замеров нет. Запишите первый замер, чтобы увидеть его на графике.'
    : key === 'water' ? 'Отметьте воду в дневнике.' : 'Добавьте приём пищи в дневник.'}</div>`;
  const values = entries.map((d) => d[key]);
  const low = body ? Math.floor(Math.min(...values) - 0.1) : 0;
  const high = Math.max(...values);
  const step = body ? Math.max(0.5, Math.ceil((high - low + 0.1) * 2 / 4) / 2)
    : Math.max(1, Math.ceil(high / 4 / (high > 400 ? 50 : 5)) * (high > 400 ? 50 : 5));
  const grid = Array.from({ length: 5 }, (_, i) =>
    `<div class="plot-rule" style="bottom:${i * 25}%"><span>${number(low + step * i)}</span></div>`).join('');
  const x = (i) => 100 * (i + 0.5) / days.length;
  const points = [];
  const labels = [];
  const marks = days.map((day, i) => {
    const end = days.length - 1;
    if (i === 0 || i === end || i === Math.round(end / 3) || i === Math.round(end * 2 / 3)) {
      labels.push(`<span style="left:${x(i)}%">${dateLabel(day.date)}</span>`);
    }
    const v = day[key];
    if (v == null) return '';
    const height = 100 * (v - low) / (4 * step);
    const caption = `${dateLabel(day.date)} · ${number(v)} ${unit}`;
    points.push(`${x(i)},${100 - height}`);
    const style = body ? `bottom:${height}%` : `height:${height}%;width:${62 / days.length}%`;
    return `<span class="${body ? 'plot-dot' : 'plot-bar'}" style="left:${x(i)}%;${style}" title="${caption}" aria-label="${caption}"></span>`;
  }).join('');
  const line = body && points.length > 1
    ? `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>` : '';
  const last = entries.at(-1);
  const caption = `${dateLabel(last.date)} · ${number(last[key])} ${unit}`;
  return `<div class="progress-card-head"><h3>${title}</h3><output class="muted small">${caption}</output></div>
    <div class="report-plot">${grid}${line}${marks}<div class="plot-dates">${labels.join('')}</div>
      <i class="plot-cursor hidden"></i>
      <input type="range" min="0" max="${days.length - 1}" value="${days.indexOf(last)}"
        aria-label="${name} по дням" aria-valuetext="${caption}">
    </div>`;
}

function drawTrend(container, days, key, fields) {
  container.innerHTML = trend(days, key, fields);
  const slider = container.querySelector('input');
  if (!slider) return;
  const cursor = container.querySelector('.plot-cursor');
  const showValue = () => {
    const index = slider.valueAsNumber;
    const day = days[index];
    const value = day[key] == null ? 'нет записи' : number(day[key]) + ' ' + fields[key][1];
    const label = dateLabel(day.date) + ' · ' + value;
    container.querySelector('output').textContent = label;
    slider.setAttribute('aria-valuetext', label);
    cursor.style.left = (index + 0.5) * 100 / days.length + '%';
    cursor.classList.remove('hidden');
  };
  slider.addEventListener('input', showValue);
  slider.addEventListener('focus', showValue);
}

export function initDiaryProgress(state, commit, toast) {
  let period = 7;
  let bodyKey = 'weightKg';
  let foodKey = 'kcal';
  const form = $('sizeForm');
  const dialog = $('sizeDialog');
  const date = $('sizeDate');
  const error = $('sizeError');
  const sizes = () => state.diary.sizes || {};

  function render() {
    const days = reportDays(state, period);
    document.querySelectorAll('[data-period]').forEach((el) => {
      el.setAttribute('aria-pressed', String(Number(el.dataset.period) === period));
    });
    const meals = seriesStats(days, 'kcal').count;
    const water = seriesStats(days, 'water').count;
    $('bodyStats').innerHTML = statsRows(days, BODY, bodyKey);
    $('foodStats').innerHTML = statsRows(days, FOOD, foodKey);
    drawTrend($('bodyTrend'), days, bodyKey, BODY);
    drawTrend($('foodTrend'), days, foodKey, FOOD);
    $('foodCoverage').textContent = `Еда отмечена за ${meals} из ${period} дней, вода за ${water} из ${period}. Средние рассчитаны по дням с записями.`;
    const dates = measurementDates(sizes());
    $('sizeHistory').classList.toggle('hidden', !dates.length);
    $('sizeHistory').querySelector('summary').textContent = `Все замеры (${dates.length})`;
    $('sizeRows').innerHTML = dates.map((d) => {
      const row = cleanSize(sizes()[d]);
      const facts = Object.entries(row).map(([key, val]) =>
        `${BODY[key][0]} ${number(val)} ${BODY[key][1]}`).join(' · ');
      return `<button type="button" class="settings-row" data-size="${d}">
        <time>${dateLabel(d)}.${d.slice(0, 4)}</time><span>${facts}</span></button>`;
    }).join('');
  }

  function loadDay() {
    const row = cleanSize(sizes()[date.value]);
    const exists = Boolean(Object.keys(row).length);
    $('sizeTitle').textContent = exists ? 'Изменить замер' : 'Новый замер';
    $('deleteSize').classList.toggle('hidden', !exists);
    error.classList.add('hidden');
    for (const key of Object.keys(BODY)) form.elements[key].value = row[key] ?? '';
  }

  $('diaryReport').addEventListener('click', (event) => {
    const btn = event.target.closest('button');
    if (!btn) return;
    if (btn.id === 'recordSize' || btn.dataset.size) {
      date.max = getLocalDateKey();
      date.value = btn.dataset.size || date.max;
      loadDay();
      dialog.showModal();
    } else if (btn.dataset.period) {
      period = Number(btn.dataset.period);
      render();
    } else if (btn.dataset.series) {
      const key = btn.dataset.series;
      if (key in BODY) bodyKey = key;
      else foodKey = key;
      render();
      document.querySelector(`[data-series="${key}"]`).focus({ preventScroll: true });
    }
  });
  date.addEventListener('change', loadDay);
  $('closeSize').addEventListener('click', () => dialog.close());

  function save(row) {
    const next = changeSize(state.profile, state.diary, date.value, row);
    if (!commit(next.profile, next.diary)) {
      error.textContent = 'Не удалось сохранить замер. Проверьте свободное место в браузере.';
      error.classList.remove('hidden');
      return;
    }
    if (row && row[bodyKey] == null) bodyKey = Object.keys(row)[0];
    if (row && date.value < shiftDateKey(getLocalDateKey(), 1 - period) && date.value >= shiftDateKey(getLocalDateKey(), -29)) {
      period = 30;
    }
    dialog.close();
    render();
    toast(row ? 'Замер сохранён' : 'Замер удалён');
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const row = cleanSize(Object.fromEntries(new FormData(form)));
    if (!Object.keys(row).length) {
      error.textContent = 'Введите вес или хотя бы один обхват.';
      error.classList.remove('hidden');
      return;
    }
    save(row);
  });
  $('deleteSize').addEventListener('click', () => {
    if (sizes()[date.value] && window.confirm('Удалить все показатели за выбранный день?')) save(null);
  });
  return render;
}
