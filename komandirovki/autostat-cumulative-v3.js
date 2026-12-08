(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sorted = values => [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b, 'ru'));
  const weekKey = item => `${item.year}-${String(item.week).padStart(2, '0')}`;
  // Переходящая неделя относится целиком к месяцу своего первого дня.
  const weekMonth = item => item.start.slice(0,7);
  const modelKey = item => JSON.stringify([item.brand,item.model]);
  const modelLabel = key => { try { return JSON.parse(key).join(' '); } catch { return ''; } };
  const number = value => new Intl.NumberFormat('ru-RU').format(value);
  const months = ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
  const demo = () => {
    // Вымышленные автомобили, территории и показатели: не содержат фактической статистики.
    const weeks = [
      {year:2026,week:40,start:'2026-09-28',end:'2026-10-04',available:true},
      {year:2026,week:41,start:'2026-10-05',end:'2026-10-11',available:true},
      {year:2026,week:42,start:'2026-10-12',end:'2026-10-18',available:false},
      {year:2026,week:43,start:'2026-10-19',end:'2026-10-25',available:true},
      {year:2026,week:44,start:'2026-10-26',end:'2026-11-01',available:true}
    ];
    const models = [
      {brand:'Демо',model:'Модель 8',fuel:'Бензин',segment:'SUV',factor:7},
      {brand:'Демо',model:'Модель 8',fuel:'Гибрид',segment:'SUV',factor:3},
      {brand:'Пример',model:'А',fuel:'Бензин',segment:'SUV',factor:10},
      {brand:'Пример',model:'Б',fuel:'Гибрид',segment:'SUV',factor:6},
      {brand:'Пример',model:'В',fuel:'Бензин',segment:'Седан',factor:5}
    ];
    const areas = [{district:'Пример округа 1',region:'Пример региона 1'},{district:'Пример округа 1',region:'Пример региона 2'},{district:'Пример округа 2',region:'Пример региона 3'}];
    const rows = [];
    weeks.filter(w => w.available).forEach((w, i) => models.forEach((m, j) => areas.forEach((area, k) => rows.push({year:w.year,week:w.week,brand:m.brand,model:m.model,fuel:m.fuel,segment:m.segment,...area,quantity:m.factor+i+k+(j%2)}))));
    return {updatedAt:'',source:'Вымышленные демонстрационные данные',weeks,rows,prices:null};
  };
  let data, selectedFuels = new Set(), isDemo = true, dataRevision = 0, comparisonSelection = null, comparisonModel = '', comparisonCustom = false, modelKeys = [];
  const selected = {week:new Set(), month:new Set(), district:new Set(), region:new Set()};
  const choices = {week:[], month:[], district:[], region:[]};
  let allRegions = true;
  const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
  function isoWeekDates(year, week) {
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const monday = new Date(jan4.getTime() - ((jan4.getUTCDay()+6)%7)*86400000 + (week-1)*7*86400000);
    const sunday = new Date(monday.getTime()+6*86400000);
    const thursday = new Date(monday.getTime()+3*86400000);
    if (thursday.getUTCFullYear() !== year) throw new Error('В источнике указан недопустимый номер недели для ISO-календаря.');
    return {start:monday.toISOString().slice(0,10),end:sunday.toISOString().slice(0,10)};
  }
  function validate(input) {
    if (!input || !Array.isArray(input.weeks) || !Array.isArray(input.rows) || !input.weeks.length) throw new Error('В файле нужны списки weeks и rows.');
    const keyset = new Set();
    for (const w of input.weeks) {
      if (!Number.isInteger(w.year) || w.year < 1900 || w.year > 2200 || !Number.isInteger(w.week) || w.week < 1 || w.week > 53 || typeof w.available !== 'boolean') throw new Error('Некорректное описание недели.');
      if (keyset.has(weekKey(w))) throw new Error('Неделя в файле указана более одного раза.');
      if ((w.start != null && !validDay(w.start)) || (w.end != null && !validDay(w.end)) || (w.start && w.end && w.end < w.start)) throw new Error('Некорректные даты недели.');
      keyset.add(weekKey(w));
    }
    const available = new Set(input.weeks.filter(w => w.available).map(weekKey));
    for (const r of input.rows) {
      if (!available.has(weekKey(r)) || !['brand','model','fuel','segment','district','region'].every(k => typeof r[k] === 'string' && r[k].trim()) || !Number.isFinite(r.quantity) || r.quantity < 0) throw new Error('Некорректная запись о продажах или неделя отсутствует в списке доступных.');
    }
    const assumedIso = input.weeks.some(w => !validDay(w.start) || !validDay(w.end));
    return {...input,assumedIso,weeks:input.weeks.map(w => validDay(w.start) && validDay(w.end) ? {...w} : {...w,...isoWeekDates(w.year,w.week)}).sort((a,b) => weekKey(a).localeCompare(weekKey(b)))};
  }
  function options(node, items, current, emptyLabel) {
    node.innerHTML = (emptyLabel ? `<option value="">${esc(emptyLabel)}</option>` : '') + items.map(item => `<option value="${esc(item.value)}">${esc(item.label)}</option>`).join('');
    if ([...node.options].some(o => o.value === current)) node.value = current;
  }
  const weekLabel = w => `${w.year}, неделя ${w.week}${w.available ? '' : ' — нет данных'}`;
  const monthLabel = key => `${months[Number(key.slice(5,7))-1]} ${key.slice(0,4)} г.`;
  function prioritizedModels(rows) {
    const priority = key => key === JSON.stringify(['UMO','8']) ? 0 : key === JSON.stringify(['UMO','5']) ? 1 : 2;
    return [...new Set(rows.map(modelKey))].sort((a,b) => priority(a)-priority(b) || modelLabel(a).localeCompare(modelLabel(b),'ru'));
  }
  function fillModelOptions(current) {
    const model = $('model-select'), query = $('model-search').value.trim().toLocaleLowerCase('ru');
    const all = modelKeys, matches = all.filter(key => modelLabel(key).toLocaleLowerCase('ru').includes(query));
    // Текущий выбор сохраняется при поиске, пока пользователь не выберет другую модель.
    const items = matches.map(value => ({value,label:modelLabel(value)}));
    if (current && !matches.includes(current) && all.includes(current)) items.unshift({value:current,label:`${modelLabel(current)} — текущий выбор`});
    options(model, items, current);
    $('model-search-help').textContent = query ? `Найдено моделей: ${matches.length}. Выберите нужную в списке ниже.` : 'UMO 8 и UMO 5 — в начале списка; доступны все модели.';
  }
  function fillMulti(kind) {
    const items = choices[kind], values = selected[kind];
    const selectedItems = items.filter(item => values.has(item.value));
    const none = {week:'Недели не выбраны',month:'Месяцы не выбраны',district:'Округа не выбраны',region:'Регионы не выбраны'};
    const all = {week:'Все недели',month:'Все месяцы',district:'Все округа',region:'Все регионы'};
    const count = {week:'Выбрано недель',month:'Выбрано месяцев',district:'Выбрано округов',region:'Выбрано регионов'};
    $(kind+'-summary').textContent = !selectedItems.length ? none[kind] : selectedItems.length === items.length ? all[kind] : selectedItems.length === 1 ? selectedItems[0].label : `${count[kind]}: ${selectedItems.length}`;
    const query = $(kind+'-search')?.value.trim().toLocaleLowerCase('ru') || '';
    const visible = items.filter(item=>item.label.toLocaleLowerCase('ru').includes(query));
    $(kind+'-options').innerHTML = visible.length ? visible.map(item=>`<label class="multi-option"><input type="checkbox" value="${esc(item.value)}" ${values.has(item.value) ? 'checked' : ''}><span>${esc(item.label)}</span></label>`).join('') : `<p class="multi-empty">${items.length ? 'Ничего не найдено.' : kind === 'region' ? 'Выберите хотя бы один округ.' : 'Нет доступных вариантов.'}</p>`;
  }
  function updateRegions() {
    choices.region = sorted(data.rows.filter(r=>selected.district.has(r.district)).map(r=>r.region)).map(value=>({value,label:value}));
    const valid = new Set(choices.region.map(item=>item.value));
    selected.region = allRegions ? new Set(valid) : new Set([...selected.region].filter(value=>valid.has(value)));
    fillMulti('region');
  }
  function fillFilters(reset = false) {
    const model = $('model-select'), oldModel = reset ? '' : model.value;
    choices.week = data.weeks.map(w => ({value:weekKey(w),label:weekLabel(w)}));
    const dated = data.weeks.length > 0 && data.weeks.every(w => validDay(w.start) && validDay(w.end));
    const monthKeys = dated ? sorted(data.weeks.map(weekMonth)).reverse() : [];
    choices.month = monthKeys.map(value=>({value,label:monthLabel(value)}));
    $('period-kind').querySelector('[value="month"]').disabled = !dated;
    if (!dated) $('period-kind').value = 'week';
    choices.district = sorted(data.rows.map(r=>r.district)).map(value=>({value,label:value}));
    if (reset) {
      const latest = [...data.weeks].reverse().find(w=>w.available);
      selected.week = new Set(latest ? [weekKey(latest)] : []);
      selected.month = new Set(latest ? [weekMonth(latest)] : []);
      selected.district = new Set(choices.district.map(item=>item.value));
      allRegions = true;
      $('district-search').value = ''; $('region-search').value = '';
      $('model-search').value = '';
    }
    fillMulti('week'); fillMulti('month'); fillMulti('district'); updateRegions();
    fillModelOptions(oldModel);
    if (!oldModel && isDemo) model.value = JSON.stringify(['Демо','Модель 8']);
    if (!oldModel && !isDemo && [...model.options].some(o => o.value === JSON.stringify(['UMO','8']))) model.value = JSON.stringify(['UMO','8']);
    const fuels = sorted(data.rows.map(r=>r.fuel));
    if (reset) selectedFuels = new Set(fuels);
    else selectedFuels = new Set([...selectedFuels].filter(f => fuels.includes(f)));
    $('fuel-options').innerHTML = fuels.length ? fuels.map(f => `<label class="fuel-option"><input type="checkbox" value="${esc(f)}" ${selectedFuels.has(f) ? 'checked' : ''}><span>${esc(f)}</span></label>`).join('') : '<span class="help">Типы топлива отсутствуют в данных.</span>';
  }
  function selectedWeeks() {
    const kind = $('period-kind').value;
    return data.weeks.filter(w => selected[kind].has(kind === 'week' ? weekKey(w) : weekMonth(w))).sort((a,b)=>a.start.localeCompare(b.start));
  }
  const chartColors = ['#167eb6','#db6b38','#619740','#8b60b1','#c28c21','#d34f74','#138e8b','#75678d','#ac6735','#608ab1'];
  function lineChart(weeks, series, label) {
    if (!weeks.length) return '<p class="chart-empty">Нет недель для выбранного периода.</p>';
    if (!series.length) return '<p class="chart-empty">Нет данных по выбранным условиям.</p>';
    const width = Math.max(380, weeks.length * 74), height = 265, left = 58, right = 22, top = 22, bottom = 52;
    const plotWidth = width-left-right, plotHeight = height-top-bottom;
    const points = series.flatMap(s=>s.values.filter(v=>v !== null));
    const max = Math.max(1,...points), x = i => weeks.length === 1 ? left+plotWidth/2 : left+plotWidth*i/(weeks.length-1);
    const y = v => top+plotHeight*(1-v/max);
    const grid = [0,.5,1].map(f => `<line x1="${left}" x2="${width-right}" y1="${y(max*f)}" y2="${y(max*f)}" class="chart-gridline"/><text x="${left-8}" y="${y(max*f)+4}" text-anchor="end" class="chart-axis">${esc(number(Math.round(max*f)))}</text>`).join('');
    const labels = weeks.map((w,i)=>`<text x="${x(i)}" y="${height-23}" text-anchor="middle" class="chart-axis">${esc(`${w.year}/${w.week}`)}</text>`).join('');
    const paths = series.map((s,si)=>{
      const color = chartColors[si%chartColors.length];
      let penDown = false;
      const path = s.values.map((v,i)=>{if(v === null){penDown=false;return '';} const adjacent = i > 0 && Date.parse(weeks[i].start+'T00:00:00Z') - Date.parse(weeks[i-1].start+'T00:00:00Z') === 7*86400000; const command = penDown && adjacent ? 'L' : 'M';penDown=true;return `${command}${x(i)},${y(v)}`;}).join(' ');
      const dots = s.values.map((v,i)=>v === null ? '' : `<circle cx="${x(i)}" cy="${y(v)}" r="${weeks.length === 1 ? 6 : 4}" fill="${color}"><title>${esc(`${s.name} · ${weekLabel(weeks[i])}: накоплено по имеющимся записям ${number(v)}`)}</title></circle>`).join('');
      return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${s.highlight ? 3.5 : 2}" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
    }).reverse().join('');
    const legend = series.map((s,si)=>{
      const known = s.values.filter(v=>v !== null);
      const value = weeks.length === 1 ? ` · ${known.length ? number(known[0]) : 'нет данных'}` : '';
      return `<span class="chart-legend-item${s.highlight ? ' chosen' : ''}"><span class="chart-swatch" style="background:${chartColors[si%chartColors.length]}"></span>${esc(s.name+value)}</span>`;
    }).join('');
    return `${points.length ? '' : '<p class="chart-empty">Нет данных по выбранным условиям.</p>'}<div class="line-chart-scroll"><svg class="line-chart" style="min-width:${Math.max(300,weeks.length * 74)}px" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title>${grid}${paths}${labels}</svg></div><div class="chart-legend">${legend}</div><p class="chart-note">Накопительно по выбранным неделям: каждая точка суммирует имеющиеся записи от первой выбранной недели. Недели без данных, без записей или не выбранные между выбранными обозначены разрывом и не считаются нулями; последующие суммы могут быть неполными. ${weeks.length === 1 ? 'Для одной недели показана точка и её значение.' : ''}</p>`;
  }
  function render() {
    const monthly = $('period-kind').value === 'month';
    $('week-field').hidden = monthly; $('month-field').hidden = !monthly;
    const weeks = selectedWeeks(), available = weeks.filter(w=>w.available), missing = weeks.filter(w=>!w.available), allowed = new Set(available.map(weekKey));
    const selectedModel = $('model-select').value;
    const filtered = data.rows.filter(r => allowed.has(weekKey(r)) && selected.district.has(r.district) && selected.region.has(r.region) && selectedFuels.has(r.fuel));
    const modelRows = filtered.filter(r => modelKey(r) === selectedModel);
    const modelPairs = modelRows.length ? modelRows : data.rows.filter(r => modelKey(r) === selectedModel && selectedFuels.has(r.fuel));
    const pairKey = r => JSON.stringify([r.segment,r.fuel]);
    const pairs = new Set(modelPairs.map(pairKey));
    const segments = new Set(modelPairs.map(r=>r.segment));
    const comparable = filtered.filter(r => pairs.has(pairKey(r)));
    const totals = new Map(), modelWeekly = new Map(), fuelWeekly = new Map();
    for (const r of comparable) {
      const key = modelKey(r), week = weekKey(r), values = modelWeekly.get(key) || new Map();
      totals.set(key, (totals.get(key) || 0) + r.quantity);
      values.set(week,(values.get(week) || 0)+r.quantity); modelWeekly.set(key,values);
    }
    for (const r of filtered) {
      const week = weekKey(r), values = fuelWeekly.get(r.fuel) || new Map();
      values.set(week,(values.get(week) || 0)+r.quantity); fuelWeekly.set(r.fuel,values);
    }
    const modelTotal = modelRows.reduce((sum,r)=>sum+r.quantity,0);
    const noDates = $('period-kind').querySelector('[value="month"]').disabled;
    $('period-help').textContent = (noDates ? 'Месячный выбор недоступен: в исходном файле указаны только номера недель, без достоверных дат.' : monthly ? `Недели отнесены к месяцу по дате начала и учтены целиком, включая переходящие: ${weeks.map(w=>`${w.year}/${w.week}`).join(', ') || 'нет'}. Поэтому итог не равен точной сумме за календарный месяц.` : 'Показаны данные за выбранные недели.') + (data.assumedIso ? ' Границы недель рассчитаны по предположению ISO: понедельник–воскресенье; в источнике даты не указаны.' : '') + (missing.length ? ` Нет данных за: ${missing.map(weekLabel).join(', ')}.` : '');
    $('summary').innerHTML = `<div class="metric"><span>Выбранная модель</span><strong>${esc(modelLabel(selectedModel) || '—')}</strong><small>За выбранный период</small></div><div class="metric"><span>Продажи модели</span><strong>${modelRows.length ? number(modelTotal) : 'Нет данных'}</strong><small>По имеющимся записям; итог может быть неполным</small></div><div class="metric"><span>Доступные недели</span><strong>${available.length} из ${weeks.length}</strong><small>${missing.length ? `Без данных: ${missing.map(w=>`${w.year}/${w.week}`).join(', ')}` : 'В выбранном периоде'}</small></div>`;
    $('model-chart-description').textContent = selectedModel ? `${modelLabel(selectedModel)} · выбранные территория и типы топлива` : 'Выберите модель.';
    $('compare-chart-description').textContent = segments.size ? `Совпадающие пары сегмента и топлива выбранной модели: ${[...new Set(modelPairs.map(r=>`${r.segment} / ${r.fuel}`))].join(', ')}. Цены не учитываются.${modelRows.length ? '' : ' У модели нет записей в выбранном периоде; характеристики определены по остальным данным.'}` : 'Для выбранной модели и топлива сегмент не найден.';
    // Суммируем только фактические записи в выбранных неделях; отсутствие записи не равно нулю.
    const valuesFor = values => {
      let total = 0;
      return weeks.map(w => {
        if (!w.available || !values?.has(weekKey(w))) return null;
        total += values.get(weekKey(w));
        return total;
      });
    };
    const selectedWeekly = new Map();
    for (const r of modelRows) selectedWeekly.set(weekKey(r),(selectedWeekly.get(weekKey(r)) || 0)+r.quantity);
    $('model-chart').innerHTML = lineChart(weeks,selectedModel ? [{name:modelLabel(selectedModel),values:valuesFor(selectedWeekly),highlight:true}] : [],'Накопительные продажи выбранной модели по выбранным неделям');
    const ordered = [...totals.entries()].sort((a,b)=>b[1]-a[1] || modelLabel(a[0]).localeCompare(modelLabel(b[0]),'ru'));
    if (selectedModel) {
      const selectedIndex = ordered.findIndex(([name]) => name === selectedModel);
      const selectedEntry = selectedIndex < 0 ? [selectedModel,null] : ordered.splice(selectedIndex,1)[0];
      ordered.unshift(selectedEntry);
    }
    if (comparisonModel !== selectedModel || comparisonSelection === null) {
      if (comparisonModel !== selectedModel) comparisonCustom = false;
      comparisonModel = selectedModel;
      comparisonSelection = new Set(ordered.filter(([name])=>name !== selectedModel).slice(0,5).map(([name])=>name));
    }
    const shown = ordered.filter(([name])=>name === selectedModel || comparisonSelection.has(name));
    $('compare-chart').innerHTML = lineChart(weeks,shown.map(([name])=>({name:modelLabel(name),values:valuesFor(modelWeekly.get(name)),highlight:name===selectedModel})),'Накопительное сравнение моделей по выбранным неделям') + (segments.has('SUV') ? '<p class="chart-note">Сегмент SUV широкий: автомобили разных размеров и цен могут попасть в сравнение.</p>' : '');
    $('compare-options').innerHTML = ordered.map(([name,value])=>`<label class="compare-option"><input type="checkbox" value="${esc(name)}" ${name===selectedModel || comparisonSelection.has(name) ? 'checked' : ''} ${name===selectedModel ? 'disabled' : ''}><span>${esc(modelLabel(name))}${name===selectedModel ? ' — выбранная модель' : ''} · ${value == null ? 'нет данных' : number(value)}</span></label>`).join('');
    $('fuel-chart').innerHTML = lineChart(weeks,sorted([...selectedFuels]).map(name=>({name,values:valuesFor(fuelWeekly.get(name))})),'Накопительные продажи по типу топлива и выбранным неделям');
  }
  function setData(input, demoMode, origin = 'file') {
    const clean = validate(input); data = clean; isDemo = demoMode; selectedFuels = new Set(); modelKeys = prioritizedModels(clean.rows); comparisonSelection = null; comparisonModel = ''; comparisonCustom = false; dataRevision++;
    $('period-kind').value = 'week'; fillFilters(true); render();
    $('analytics-content').hidden = false;
    $('file-error').hidden = true;
    const updated = data.updatedAt && !Number.isNaN(Date.parse(data.updatedAt)) ? new Intl.DateTimeFormat('ru-RU', {day:'2-digit', month:'2-digit', year:'numeric'}).format(new Date(data.updatedAt)) : '';
    $('data-notice').textContent = demoMode ? 'Показаны вымышленные данные для проверки интерфейса. Это не статистика АВТОСТАТ.' : `${origin === 'saved' ? 'Показаны данные, ранее сохранённые в этом браузере' : 'Загружен файл с устройства'}${updated ? `. Дата обновления данных в файле: ${updated}` : ''}. Данные не обновляются автоматически; для новой статистики загрузите свежий файл.`;
  }
  // Сохранение выполняется только на устройстве пользователя; сеть и другие браузеры не участвуют.
  function openDatabase() {
    return new Promise((resolve, reject) => {
      let request;
      try { request = indexedDB.open('umo-autostat-local', 1); }
      catch (error) { reject(error); return; }
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('snapshots')) request.result.createObjectStore('snapshots'); };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Хранилище недоступно'));
      request.onblocked = () => reject(new Error('Хранилище занято в другой вкладке'));
    });
  }
  async function storageAction(mode, action) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      let tx, request;
      try { tx = db.transaction('snapshots', mode); request = action(tx.objectStore('snapshots')); }
      catch (error) { db.close(); reject(error); return; }
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = tx.onerror = () => { db.close(); reject(tx.error || request.error || new Error('Ошибка хранилища')); };
    });
  }
  const savedMessage = savedAt => {
    const date = new Date(savedAt);
    const formatted = Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('ru-RU', {dateStyle:'short', timeStyle:'short'}).format(date);
    return `Файл сохранён только в этом браузере${formatted ? ` (${formatted})` : ''}. Данные не синхронизируются между сотрудниками и не обновляются автоматически.`;
  };
  const showStorage = text => { $('storage-notice').textContent = text; $('storage-notice').hidden = false; };
  let storageQueue = Promise.resolve();
  const enqueueStorage = operation => { const result = storageQueue.then(operation, operation); storageQueue = result.catch(()=>{}); return result; };
  $('data-file').addEventListener('change', async event => {
    const file = event.target.files?.[0]; if (!file) return;
    event.target.value = '';
    const startedRevision = ++dataRevision;
    if (!data) $('data-notice').textContent = 'Загружаем выбранный файл…';
    try {
      const input = JSON.parse(await file.text());
      if (startedRevision !== dataRevision) return;
      setData(input, false);
      const revision = dataRevision, savedAt = new Date().toISOString();
      try {
        await enqueueStorage(() => storageAction('readwrite', store => store.put({input, savedAt}, 'latest')));
        $('forget-data').hidden = false;
        if (revision === dataRevision) showStorage(savedMessage(savedAt));
      } catch {
        if (revision === dataRevision) showStorage('Не удалось сохранить новый файл в браузере. Данные видны сейчас, но после обновления страницы может вернуться предыдущий файл. Чтобы увидеть новые данные, загрузите файл снова.');
      }
    } catch (error) { if (startedRevision === dataRevision) { if (!data) $('data-notice').textContent = 'Статистика ещё не загружена. Выберите подготовленный JSON-файл на устройстве.'; $('file-error').textContent = `Не удалось загрузить файл: ${error.message}`; $('file-error').hidden = false; } }
  });
  $('demo-button').addEventListener('click',()=>{ setData(demo(),true); $('storage-notice').hidden = true; });
  $('forget-data').addEventListener('click', async () => {
    const revision = dataRevision;
    try {
      await enqueueStorage(() => storageAction('readwrite', store => store.delete('latest')));
      $('forget-data').hidden = true;
      if (revision === dataRevision && !isDemo) { dataRevision++; data = undefined; $('analytics-content').hidden = true; $('data-notice').textContent = 'Данные удалены из этого браузера. Выберите подготовленный JSON-файл для просмотра статистики.'; }
      showStorage('Сохранённые данные удалены с этого устройства.');
    } catch { showStorage('Не удалось удалить сохранённые данные из браузера.'); }
  });
  const filtersChanged = () => {if (!comparisonCustom) comparisonSelection = null; render();};
  $('reset-filters').addEventListener('click',()=>{selectedFuels.clear();comparisonSelection=null;comparisonCustom=false;$('period-kind').value='week';fillFilters(true);render();});
  for (const kind of ['week','month','district','region']) {
    $(kind+'-options').addEventListener('change',e=>{
      if(e.target.type !== 'checkbox') return;
      if(e.target.checked) selected[kind].add(e.target.value); else selected[kind].delete(e.target.value);
      if(kind === 'region') allRegions = choices.region.length > 0 && choices.region.every(item=>selected.region.has(item.value));
      if(kind === 'district') updateRegions();
      const focusedValue = e.target.value;
      fillMulti(kind);
      [...$(kind+'-options').querySelectorAll('input')].find(input=>input.value === focusedValue)?.focus();
      filtersChanged();
    });
    document.querySelector(`[data-multi-all="${kind}"]`).addEventListener('click',()=>{
      selected[kind] = new Set(choices[kind].map(item=>item.value));
      if(kind === 'region') allRegions = true;
      if(kind === 'district') updateRegions();
      fillMulti(kind); filtersChanged();
    });
    document.querySelector(`[data-multi-clear="${kind}"]`).addEventListener('click',()=>{
      selected[kind].clear();
      if(kind === 'region') allRegions = false;
      if(kind === 'district') updateRegions();
      fillMulti(kind); filtersChanged();
    });
  }
  for (const kind of ['district','region']) $(kind+'-search').addEventListener('input',()=>fillMulti(kind));
  document.addEventListener('click',event=>{
    for (const kind of ['week','month','district','region']) {
      const panel = $(kind+'-multi'); if(!panel.contains(event.target)) panel.open = false;
    }
  });
  document.addEventListener('keydown',event=>{
    if(event.key !== 'Escape') return;
    for (const kind of ['week','month','district','region']) {
      const panel = $(kind+'-multi'); if(panel.open && panel.contains(document.activeElement)){panel.open=false;panel.querySelector('summary').focus();}
    }
  });
  $('model-search').addEventListener('input',()=>fillModelOptions($('model-select').value));
  $('compare-options').addEventListener('change',e=>{if(e.target.type !== 'checkbox')return; comparisonCustom=true; if(e.target.checked)comparisonSelection.add(e.target.value);else comparisonSelection.delete(e.target.value);render();});
  for (const id of ['period-kind','model-select']) $(id).addEventListener('change',filtersChanged);
  $('fuel-options').addEventListener('change',e=>{if(e.target.type !== 'checkbox')return; if(e.target.checked)selectedFuels.add(e.target.value);else selectedFuels.delete(e.target.value);filtersChanged();});
  (async () => {
    const initialRevision = dataRevision;
    try {
      const saved = await enqueueStorage(() => storageAction('readonly', store => store.get('latest')));
      if (dataRevision !== initialRevision) return;
      if (saved && saved.input) {
        setData(saved.input, false, 'saved');
        $('forget-data').hidden = false;
        showStorage(savedMessage(saved.savedAt));
      } else $('data-notice').textContent = 'Статистика ещё не загружена. Выберите подготовленный JSON-файл на устройстве.';
    } catch (error) {
      if (dataRevision === initialRevision) {
        $('data-notice').textContent = 'Статистика ещё не загружена. Выберите подготовленный JSON-файл на устройстве.';
        showStorage('Не удалось открыть сохранённые данные браузера. Файл можно загрузить вручную; после обновления страницы его может потребоваться выбрать снова.');
      }
    }
  })();
})();

