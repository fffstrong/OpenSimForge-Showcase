'use strict';

const $ = selector => document.querySelector(selector);
const hero = $('#hero'), preview = $('#preview'), gallery = $('#gallery');
const query = $('#query'), grid = $('.grid'), statusLine = $('#status');
const player = $('#player'), film = $('#film'), about = $('#architecture');
const labels = {
  nav: ['演示库','Gallery'], about: ['项目架构','Architecture'], gallery: ['全部演示','Demo library'],
  clear: ['清除筛选','Clear filters'], featured: ['精选演示','Featured'], watch: ['播放演示','Watch demo'],
  top: ['回到顶部','Back to top'], all: ['全部','All'], prev: ['上一条','Previous'], next: ['下一条','Next'],
  search: ['搜索演示','Search demos'], close: ['关闭','Close'], share: ['复制链接','Copy link'],
  copied: ['链接已复制','Link copied'], pause: ['暂停预览','Pause preview'], play: ['播放预览','Play preview'],
  none: ['没有匹配的演示','No matching demos'], error: ['载入失败，点击重试','Load failed. Try again'],
  source: ['播放线路','Video source'], auto: ['自动选源','Auto'], webm: ['兼容播放','WebM'],
  original: ['原片','Original'], retry: ['重试','Retry'], tap: ['请点播放','Press play'],
  switching: ['正在切换线路…','Switching source…'],
  failed: ['加载失败','Playback failed'], lang: ['Switch to English','切换至中文'],
  title: ['物理仿真演示库','Simulation gallery']
};
const layers = [
  ['物理算子','Physics operators'], ['求解与跨域交互','Solvers and coupling'],
  ['碰撞与几何','Collision and geometry'], ['材质与光追渲染','Materials and ray tracing'],
  ['OpenUSD 资产与验证','OpenUSD assets and validation']
];
let lang = 'zh', data, featured, selected = 'all', current = 0;
let results = [], playlist = [], playing = 0, notice;
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;
let visible = false;
const tr = key => labels[key][lang === 'en' ? 1 : 0];
const pad = n => String(n).padStart(2, '0');
const duration = d => pad(Math.floor(Math.round(d.seconds) / 60)) + ':' + pad(Math.round(d.seconds) % 60);
const poster = d => 'posters/' + d.id + '.jpg?v=' + d.rev;
const video = d => 'videos/newton_v9/' + d.id + '.mp4?v=' + d.rev;
const text = (target, value) => { $(target).textContent = value; };
function label(el, key) {
  el.setAttribute('aria-label', tr(key));
  el.title = tr(key);
}
function button(caption, click) {
  const b = document.createElement('button');
  b.textContent = caption;
  b.onclick = click;
  return b;
}
// The two mirrors use the same committed MP4s as the Pages site.
const mirrorRevision = 'f8658b366bd72d3e371d820a7c038940af2282dc';
const mirror = host => 'https://' + host + '.jsdelivr.net/gh/fffstrong/OpenSimForge-Showcase@' + (host === 'cdn' ? mirrorRevision.slice(0, 7) : mirrorRevision) + '/';
const sources = {
  pages: d => video(d),
  cdn: d => mirror('cdn') + video(d).split('?')[0],
  gcore: d => mirror('gcore') + video(d).split('?')[0],
  webm: d => 'videos/compat/' + d.id + '.webm?v=' + d.rev
};
const sourcePicker = $('#source');
let lastGood = '';
function sourceOrder(media) {
  if (media === film && sourcePicker.value !== 'auto') return [sourcePicker.value];
  const routes = ['pages', 'cdn', 'gcore'];
  if (media.canPlayType('video/webm; codecs="vp9"')) {
    if (media.canPlayType('video/mp4; codecs="avc1.64001F"')) routes.push('webm');
    else routes.unshift('webm');
  }
  return lastGood && routes.includes(lastGood) ? [lastGood, ...routes.filter(x => x !== lastGood)] : routes;
}
function setPoster(image, demo) {
  const fallback = ['cdn', 'gcore'];
  image.onerror = () => {
    if (fallback.length) image.src = mirror(fallback.shift()) + poster(demo).split('?')[0];
    else image.onerror = null;
  };
  image.src = poster(demo);
}
function setMessage(key) {
  text('#message', key ? tr(key) : '');
  $('#retry').hidden = key !== 'failed';
}
// Keep timers and callbacks scoped to one element and one active request.
function createPlayback(media) {
  const isFilm = media === film;
  let timer, demo, queue, resumeAt, serial = 0;
  function active() {
    return isFilm ? player.open : visible && !paused && !player.open && !about.open && !document.hidden;
  }
  function stop() {
    serial++;
    clearTimeout(timer);
    media.onwaiting = media.onerror = media.onplaying = media.onpause = media.onplay = null;
    media.pause();
    media.removeAttribute('src');
    media.load();
    demo = null;
  }
  function attempt() {
    const token = ++serial;
    clearTimeout(timer);
    const route = queue.shift();
    if (!route) {
      stop();
      if (isFilm) setMessage('failed');
      else { paused = true; syncPreview(); }
      return;
    }
    function next() {
      if (token !== serial) return;
      if (media.currentTime > 0) resumeAt = media.currentTime;
      if (isFilm) setMessage('switching');
      attempt();
    }
    function watch() {
      clearTimeout(timer);
      if (!active()) return;
      timer = setTimeout(() => {
        if (active() && media.readyState < 3) next();
      }, queue.length ? 5500 : 15000);
    }
    media.onerror = () => { if (media.error) next(); };
    media.onwaiting = media.onplay = watch;
    media.onpause = () => { if (media.paused) clearTimeout(timer); };
    media.onplaying = () => {
      if (token !== serial || media.readyState < 2) return;
      clearTimeout(timer);
      if (!isFilm || sourcePicker.value === 'auto') lastGood = route;
      if (isFilm) setMessage('');
    };
    media.src = sources[route](demo);
    media.load();
    if (resumeAt) media.currentTime = resumeAt;
    if (active()) play();
  }
  function play() {
    if (!demo || !active()) return;
    const token = serial;
    media.play().catch(error => {
      if (token !== serial || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        clearTimeout(timer);
        if (isFilm) setMessage('tap');
        else { paused = true; syncPreview(); }
      } else if (media.onerror && media.error) media.onerror();
    });
  }
  return {
    start(item, time = 0) {
      stop();
      demo = item;
      queue = sourceOrder(media);
      resumeAt = time;
      media.poster = poster(item);
      if (isFilm) {
        setMessage('');
        $('#original').href = sources.pages(item);
      }
      attempt();
    },
    sync() {
      if (!active()) { clearTimeout(timer); media.pause(); }
      else if (!demo) this.start(featured[current], featured[current].previewStart);
      else if (media.paused) play();
    },
    stop
  };
}
const trailer = createPlayback(preview);
const movie = createPlayback(film);

function syncPreview() {
  label($('#motion'), paused ? 'play' : 'pause');
  $('#motion use').setAttribute('href', paused ? '#play' : '#pause');
  trailer.sync();
}
function feature(i) {
  const demo = featured[current = i];
  text('h1', demo[lang]);
  text('#featureGroup', data.groups[demo.group][lang]);
  text('#position', pad(i + 1) + ' / ' + pad(featured.length));
  text('.meta time', duration(demo));
  trailer.start(demo, demo.previewStart);
  Array.from($('.rail').children).forEach((el, n) => el.setAttribute('aria-pressed', n === i));
  syncPreview();
}
function filter() {
  const term = query.value.trim().toLowerCase();
  results = data.demos.filter(d => {
    if (selected !== 'all' && selected !== d.group) return false;
    const group = data.groups[d.group];
    const index = [d.zh,d.en,d.id.replaceAll('_',' '),group.zh,group.en].join(' ').toLowerCase();
    return term.split(/\s+/).every(word => index.includes(word));
  });
  hero.hidden = !!term;
  $('#clear').hidden = !term && selected === 'all';
  text('#count', results.length);
  text('.heading [data-text]', selected === 'all' ? tr('gallery') : data.groups[selected][lang]);
  for (const el of $('.filters').children) el.setAttribute('aria-pressed', el.dataset.group === selected);
  const cards = document.createDocumentFragment();
  for (const demo of results) {
    const card = $('#tile').content.firstElementChild.cloneNode(true);
    setPoster(card.querySelector('img'), demo);
    card.querySelector('strong').textContent = demo[lang];
    card.querySelector('small').textContent = data.groups[demo.group][lang];
    card.querySelector('time').textContent = duration(demo);
    if (demo.width / demo.height > 2.5) card.classList.add('wide');
    card.onclick = () => openFilm(demo, Array.from(grid.children)
      .sort((a,b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft).map(c => c.demo));
    card.demo = demo;
    cards.append(card);
  }
  grid.replaceChildren(cards);
  statusLine.hidden = results.length > 0;
  statusLine.textContent = tr('none');
}
function translate() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.title = 'create anything · ' + tr('title');
  document.querySelectorAll('[data-text]').forEach(el => el.textContent = tr(el.dataset.text));
  document.querySelectorAll('.dismiss').forEach(el => label(el, 'close'));
  text('#language span', lang === 'zh' ? 'EN' : '中文');
  label($('#language'),'lang');
  query.placeholder = tr('search');
  query.setAttribute('aria-label', tr('search'));
  label($('#share'), 'share');
  label(sourcePicker, 'source');
  label($('#jump'), 'nav');
  $('#architecture ol').replaceChildren(...layers.map((item, i) => {
    const li = document.createElement('li'), no = document.createElement('b');
    no.textContent = 'L' + (i + 1);
    li.append(no, item[lang === 'zh' ? 0 : 1]);
    return li;
  }));
  $('.filters').replaceChildren(...['all', ...Object.keys(data.groups)].map(group => {
    const b = button(group === 'all' ? tr('all') : data.groups[group][lang], () => {
      const atTop = gallery.getBoundingClientRect().top < 0;
      selected = group;
      filter();
      if (atTop) gallery.scrollIntoView({ behavior: 'instant' });
    });
    b.dataset.group = group;
    return b;
  }));
  $('.rail').replaceChildren(...featured.map((demo,i) => {
    const b = button('', () => feature(i));
    const img = new Image();
    img.alt = b.title = demo[lang];
    setPoster(img, demo);
    b.append(img);
    return b;
  }));
  feature(current);
  filter();
}
function sequence() {
  text('#sequence', (playing + 1) + ' / ' + playlist.length);
}
function showFilm(index) {
  clearTimeout(notice);
  playing = (index + playlist.length) % playlist.length;
  const d = playlist[playing];
  text('#playing', d[lang]);
  text('#details', [data.groups[d.group][lang], d.width + ' × ' + d.height, duration(d)].join('   ·   '));
  sequence();
  $('#prev').disabled = $('#nextFilm').disabled = playlist.length < 2;
  film.style.aspectRatio = d.width + ' / ' + d.height;
  movie.start(d);
}
function openFilm(demo, list) {
  playlist = list;
  if (!player.showModal) { location.href = video(demo); return; }
  if (!player.open) player.showModal();
  syncPreview();
  showFilm(list.indexOf(demo));
}
function openAbout() {
  about.showModal();
  syncPreview();
}
function route() {
  const key = location.hash.slice(1);
  const demo = data.demos.find(d => d.id === key);
  if (key === 'architecture') openAbout();
  if (demo) openFilm(demo, data.demos);
}
function setup(catalog) {
  data = catalog;
  featured = data.featured.map(id => data.demos.find(d => d.id === id));
  translate();
  $('#language').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; translate(); };
  $('#motion').onclick = () => { paused = !paused; syncPreview(); };
  $('#watch').onclick = () => openFilm(featured[current], featured);
  $('#clear').onclick = () => { selected = 'all'; query.value = ''; filter(); };
  query.oninput = filter;
  new IntersectionObserver(entries => {
    $('#jump').hidden = entries[0].boundingClientRect.top >= 0 || entries[0].isIntersecting;
  }).observe($('.heading'));
  query.onkeydown = e => {
    if (e.key === 'Enter') { query.blur(); grid.querySelector('button')?.focus(); }
  };
  $('#prev').onclick = () => showFilm(playing - 1);
  $('#nextFilm').onclick = () => showFilm(playing + 1);
  sourcePicker.onchange = () => movie.start(playlist[playing], film.currentTime);
  $('#retry').onclick = () => movie.start(playlist[playing]);
  hero.onclick = e => {
    if (!e.target.closest('button') && !e.target.closest('.rail')) openFilm(featured[current], featured);
  };
  $('#share').onclick = async () => {
    const url = new URL(location.href);
    url.hash = playlist[playing].id;
    try {
      await navigator.clipboard.writeText(url.href);
      text('#sequence', tr('copied'));
      clearTimeout(notice);
      notice = setTimeout(sequence, 1800);
    } catch { prompt(tr('share'), url.href); }
  };
  document.querySelectorAll('.about').forEach(b => b.onclick = openAbout);
  for (const dialog of [about,player]) {
    dialog.querySelector('.dismiss').onclick = () => dialog.close();
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    };
    dialog.onclose = () => {
      if (dialog === player) {
        movie.stop();
      }
      if (/^#(N9_|architecture)/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
      syncPreview();
    };
  }
  document.addEventListener('keydown', e => {
    if (player.open) {
      if (e.target !== film && e.target !== sourcePicker && playlist.length > 1 && ['ArrowLeft','ArrowRight'].includes(e.key)) {
        showFilm(playing + (e.key === 'ArrowLeft' ? -1 : 1));
      }
    } else if (!about.open && e.key === '/' && e.target !== query && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      query.focus();
    }
  });
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    syncPreview();
  }).observe(hero);
  document.addEventListener('visibilitychange', syncPreview);
  window.addEventListener('hashchange', route);
  route();
}
fetch('catalog.json?v=9').then(r => {
  if (!r.ok) throw Error(r.status);
  return r.json();
}).then(setup).catch(err => {
  console.error(err);
  statusLine.hidden = false;
  statusLine.replaceChildren(button(tr('error'), () => location.reload()));
});
