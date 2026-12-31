'use strict';

const $ = selector => document.querySelector(selector);
const hero = $('#hero'), preview = $('#preview'), gallery = $('#gallery');
const query = $('#query'), grid = $('.grid'), statusLine = $('#status');
const player = $('#player'), film = $('#film'), about = $('#architecture');
const labels = {
  review: ['复测未通过','Failed retests'], inspect: ['定位问题','Inspect frame'],
  backFrame: ['上一帧','Previous frame'], forwardFrame: ['下一帧','Next frame'],
  nav: ['演示库','Gallery'], about: ['项目架构','Architecture'], gallery: ['全部演示','Demo library'],
  clear: ['清除筛选','Clear filters'], featured: ['精选演示','Featured'], watch: ['播放演示','Watch demo'],
  top: ['回到顶部','Back to top'], all: ['全部','All'], prev: ['上一条','Previous'], next: ['下一条','Next'],
  search: ['搜索演示','Search demos'], close: ['关闭','Close'], share: ['复制链接','Copy link'],
  copied: ['链接已复制','Link copied'], pause: ['暂停预览','Pause preview'], play: ['播放预览','Play preview'],
  none: ['没有匹配的演示','No matching demos'], error: ['载入失败，点击重试','Load failed. Try again'],
  source: ['播放线路','Video source'], auto: ['自动选源','Auto'], webm: ['兼容播放','WebM'],
  fast: ['流畅','Fast'], high: ['原画','Original quality'],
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
function forReview(demo) {
  return demo.review?.status === 'failed' && demo.review.rev === demo.rev;
}
function renderProfile(demo) {
  if (demo.renderProfileRev !== demo.rev) return '';
  if (demo.renderProfile === 'preview') return 'RTX Preview';
  if (demo.renderProfile === 'fine') return 'RTX Fine';
  if (demo.renderProfile === 'comparison') return lang === 'zh' ? '对照视图' : 'Comparison';
  const old = /^legacy_(\d+)p_(\d+)spp$/.exec(demo.renderProfile);
  return old ? 'RTX ' + old[1] + 'p ' + old[2] + ' spp' : '';
}
function filmDetails(demo, size) {
  return [forReview(demo) && tr('review'), data.groups[demo.group][lang], size, duration(demo), renderProfile(demo)]
    .filter(Boolean).join('   ·   ');
}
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
const mirrorRevision = 'df5b23e565352ed408bb33bdea76ae54c6424040';
const mirror = (host, demo) => 'https://' + host + '.jsdelivr.net/gh/fffstrong/OpenSimForge-Showcase@' + (demo.mediaRevision || (host === 'cdn' ? mirrorRevision.slice(0, 7) : mirrorRevision)) + '/';
const sources = {
  pages: d => video(d),
  cdn: d => mirror('cdn', d) + video(d).split('?')[0],
  gcore: d => mirror('gcore', d) + video(d).split('?')[0],
  webm: d => 'videos/compat/' + d.id + '.webm?v=' + d.rev
};
const sourcePicker = $('#source');
// Use one bounded request per route at startup, never three full video downloads.
const hosts = ['pages', 'cdn', 'gcore'];
const streamRevision = 'df5b23e565352ed408bb33bdea76ae54c6424040';
const streamURL = (host, d, abbreviated = false) => {
  const pin = d.mediaRevision || streamRevision;
  const revision = abbreviated ? pin.slice(0, 7) : pin;
  const path = 'videos/stream/' + d.id + '.mp4';
  return host === 'pages' ? path + '?v=' + d.rev :
    'https://' + host + '.jsdelivr.net/gh/fffstrong/OpenSimForge-Showcase@' + revision + '/' + path;
};
const connection = navigator.connection;
const timings = new Map();
let best = '', tested = false, previewReady = false;
try {
  const cached = JSON.parse(sessionStorage.getItem('route'));
  if (cached && hosts.includes(cached.host) && Date.now() - cached.at < 600000) best = cached.host;
} catch { /* Storage may be disabled. */ }
function remember(host) {
  if (!hosts.includes(host)) return;
  best = host;
  try { sessionStorage.setItem('route', JSON.stringify({host, at:Date.now()})); } catch {}
}
async function probe(demo) {
  const abort = new AbortController();
  const limit = setTimeout(() => abort.abort(), 3200);
  const start = performance.now();
  await Promise.allSettled(hosts.map(async host => {
    const r = await fetch(streamURL(host, demo), {
      headers: {Range:'bytes=0-32767'}, cache:'no-store', signal:abort.signal
    });
    if (r.status !== 206) { await r.body?.cancel(); return; }
    const chunk = new Uint8Array(await r.arrayBuffer());
    if (chunk.length !== 32768 || String.fromCharCode(...chunk.slice(4,8)) !== 'ftyp') return;
    const ms = performance.now() - start;
    timings.set(host, ms);
    if (!tested) {
      tested = true;
      remember(host);
      trailer.upgrade(host);
      enablePreview();
    }
  }));
  clearTimeout(limit);
}
function rankedHosts() {
  const score = host => host === best ? 0 : timings.get(host) ?? Infinity;
  return hosts.slice().sort((a,b) => score(a) - score(b));
}
function sourceOrder(media) {
  const preference = media === film ? sourcePicker.value : 'high';
  if (preference === 'cdn' || preference === 'gcore') {
    return [{host:preference, compact:false}, {host:'pages', compact:false}];
  }
  if (preference in sources) return [{host:preference, compact:false}];
  const ranked = rankedHosts();
  const slow = connection?.saveData || connection?.downlink < 5 || !tested || timings.get(ranked[0]) > 300;
  const compact = preference === 'fast' || (preference === 'auto' && slow);
  const queue = ranked.map(host => ({host, compact}));
  // Keep an original available even if a mirror hasn't cached the smaller file.
  if (compact) queue.push({host:ranked[0], compact:false});
  if (media.canPlayType('video/webm; codecs="vp9"')) {
    const fallback = {host:'webm', compact:false};
    if (media.canPlayType('video/mp4; codecs="avc1.64001F"')) queue.push(fallback);
    else queue.unshift(fallback);
  }
  return queue;
}
function sourceURL(route, demo) {
  if (route.compact) return streamURL(route.host, demo, route.abbreviated);
  const item = route.abbreviated ? {...demo, mediaRevision:demo.mediaRevision.slice(0, 7)} : demo;
  return sources[route.host](item);
}

// Keep bandwidth available for the user's clip, especially on cold mobile loads.
const posters = [];
let loadingPosters = 0;
function setPoster(image, demo) {
  posters.push({image, demo});
  queueMicrotask(loadPosters);
}
function loadPosters() {
  while (!player.open && loadingPosters < 3 && posters.length) {
    const {image, demo} = posters.shift();
    if (!image.isConnected) continue;
    loadingPosters++;
    const fallback = ['cdn', 'gcore'];
    const finish = () => {
      image.onload = image.onerror = null;
      loadingPosters--;
      loadPosters();
    };
    image.fetchPriority = 'low';
    image.onload = finish;
    image.onerror = () => {
      if (fallback.length && image.isConnected) {
        image.src = mirror(fallback.shift(), demo) + poster(demo).split('?')[0];
      } else finish();
    };
    image.src = poster(demo);
  }
}
function setMessage(key) {
  text('#message', key ? tr(key) : '');
  $('#retry').hidden = key !== 'failed';
}
// Keep timers and callbacks scoped to one element and one active request.
function createPlayback(media) {
  const isFilm = media === film;
  let timer, demo, queue, resumeAt, currentRoute, serial = 0;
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
    const route = currentRoute = queue.shift();
    if (!route) {
      stop();
      if (isFilm) setMessage('failed');
      else { paused = true; syncPreview(); }
      return;
    }
    function next() {
      if (token !== serial) return;
      if (media.currentTime > 0) resumeAt = media.currentTime;
      if (isFilm) {
        setMessage('switching');
        if (sourcePicker.value === 'auto' && !route.compact) {
          for (const option of queue) if (option.host !== 'webm' && !option.abbreviated) option.compact = true;
        }
      }
      attempt();
    }
    function watch() {
      clearTimeout(timer);
      if (!active()) return;
      // Quickly abandon a silent host, but allow a stream already receiving data to buffer.
      const starting = media.readyState === 0;
      // On a cold connection, the compact Pages stream can take several seconds to respond.
      const startLimit = isFilm && route.host === 'pages' ? 12000 : 1650;
      const timeout = starting && queue.length ? startLimit : queue.length && !isFilm ? 5000 : 15000;
      timer = setTimeout(() => {
        if (!active() || media.readyState >= 3 || token !== serial) return;
        if (starting && media.readyState > 0) watch();
        else next();
      }, timeout);
    }
    media.onerror = () => {
      if (!media.error || token !== serial) return;
      // Some CDN edges cache a failed response for one spelling of the commit.
      const mirrored = route.host === 'cdn' || route.host === 'gcore';
      if (mirrored && (route.compact || demo.mediaRevision) && !route.abbreviated) {
        queue.unshift({...route, abbreviated:true});
      }
      next();
    };
    media.onwaiting = media.onplay = watch;
    media.onpause = () => { if (media.paused) clearTimeout(timer); };
    media.onplaying = () => {
      if (token !== serial || media.readyState < 2) return;
      clearTimeout(timer);
      if (isFilm && !hosts.includes(sourcePicker.value)) remember(route.host);
      if (isFilm) {
        setMessage('');
        const size = media.videoWidth + ' × ' + media.videoHeight;
        text('#details', filmDetails(demo, size));
      }
    };
    const src = sourceURL(route, demo);
    media.preload = active() ? 'auto' : 'none';
    if (media.getAttribute('src') !== src || media.error) {
      media.src = src;
      media.load();
    }
    if (isFilm) {
      const size = route.compact ? (demo.width / demo.height < 2 ? '960 × 540' : '1440 × 436')
        : demo.width + ' × ' + demo.height;
      text('#details', filmDetails(demo, size));
    }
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
    upgrade(host) {
      if (!demo || !active() || media.readyState > 0 || currentRoute.host === host ||
          currentRoute.host === 'webm' || !queue.length) return;
      const i = queue.findIndex(r => r.host === host);
      if (i < 0) return;
      queue.unshift(queue.splice(i,1)[0]);
      attempt();
    },
    start(item, time = 0) {
      const order = sourceOrder(media);
      const warm = isFilm && !demo && !media.error &&
        media.getAttribute('src') === sourceURL(order[0], item);
      if (!warm) stop();
      demo = item;
      queue = order;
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

function enablePreview() {
  if (previewReady) return;
  previewReady = true;
  syncPreview();
}
function syncPreview() {
  label($('#motion'), paused ? 'play' : 'pause');
  $('#motion use').setAttribute('href', paused ? '#play' : '#pause');
  if (previewReady) trailer.sync();
}
function feature(i) {
  const demo = featured[current = i];
  text('h1', demo[lang]);
  text('#featureGroup', data.groups[demo.group][lang]);
  text('#position', pad(i + 1) + ' / ' + pad(featured.length));
  text('.meta time', duration(demo));
  if (previewReady) trailer.start(demo, demo.previewStart);
  else preview.poster = poster(demo);
  Array.from($('.rail').children).forEach((el, n) => el.setAttribute('aria-pressed', n === i));
  syncPreview();
}
// Start just one native metadata request on deliberate intent. Reuse the same
// element and response on click. Touch devices don't download on scroll.
let intentTimer;
function anticipate(item) {
  clearTimeout(intentTimer);
  if (connection?.saveData || player.open || about.open) return;
  const src = sourceURL(sourceOrder(film)[0], item);
  if (film.getAttribute('src') === src) return;
  film.preload = 'metadata';
  film.src = src;
}
const posterObserver = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting || !target.isConnected) continue;
    posterObserver.unobserve(target);
    setPoster(target.querySelector('img'), target.demo);
  }
}, {rootMargin:'100px 0px'});
function isFlexible(group) {
  return data.deformables.children.includes(group);
}
function choose(group) {
  selected = group;
  const url = new URL(location.href);
  if (group === 'all') url.searchParams.delete('group');
  else url.searchParams.set('group', group);
  history.replaceState(null, '', url);
  filter();
}
// One material can appear in several films. Keep comparisons intact and
// make each material directly playable and shareable from the same page.
function liquidDemo(asset) {
  const demo = data.demos.find(d => d.id === asset.demo);
  return { ...demo, subject: asset.id, zh: asset.zh, en: asset.en, focus: asset.focus };
}
function liquidIndex() {
  const box = $('#materials');
  box.hidden = selected !== 'liquid';
  if (box.hidden) return;
  const ids = new Set(results.map(d => d.id));
  const clips = data.materials.filter(a => ids.has(a.demo)).map(liquidDemo);
  box.hidden = !clips.length;
  const heading = document.createElement('h3');
  heading.textContent = lang === 'zh' ? '按资产观看 · ' + clips.length : 'Watch by material · ' + clips.length;
  const choices = clips.map(d => {
    const b = button(d[lang], () => openFilm(d, clips));
    b.title = d.focus[lang];
    b.dataset.material = d.subject;
    b.setAttribute('aria-haspopup', 'dialog');
    b.onpointerdown = () => anticipate(d);
    return b;
  });
  box.replaceChildren(heading, ...choices);
}

function filter() {
  const term = query.value.trim().toLowerCase();
  results = data.demos.filter(d => {
    if (selected === 'review' && !forReview(d)) return false;
    if (selected === 'deformables' && !isFlexible(d.group)) return false;
    // Only the primary category controls membership. Interaction labels are searchable.
    if (Object.hasOwn(data.groups, selected) && selected !== d.group) return false;
    if (!term) return true;
    const group = data.groups[d.group];
    const index = [
      d.zh, d.en, d.id, d.id.replaceAll('_',' '), group.zh, group.en,
      d.interaction?.zh, d.interaction?.en,
      isFlexible(d.group) ? data.deformables.zh + " " + data.deformables.en : "",
      ...(forReview(d) ? [...labels.review, d.focus.zh, d.focus.en] : []),
      ...(d.tags || [])
    ].join(' ').toLowerCase();
    return term.split(/\s+/).every(word => index.includes(word));
  });
  hero.hidden = !!term || selected !== 'all';
  $('#clear').hidden = !term && selected === 'all';
  text('#count', results.length);
  const parent = isFlexible(selected) ? 'deformables' : selected;
  const flexible = parent === 'deformables';
  text('.heading [data-text]', selected === 'review' ? tr('review') : selected === 'all' ? tr('gallery') :
    flexible ? data.deformables[lang] : data.groups[selected][lang]);
  $('.branches').hidden = !flexible;
  for (const el of $('.filters').children) el.setAttribute('aria-pressed', el.dataset.group === parent);
  for (const el of $('.branches').children) el.setAttribute('aria-pressed', el.dataset.group === selected);
  clearTimeout(intentTimer);
  posterObserver.disconnect();
  const cards = document.createDocumentFragment();
  for (const demo of results) {
    const card = $('#tile').content.firstElementChild.cloneNode(true);
    card.onpointerenter = e => {
      if (e.pointerType === 'mouse') intentTimer = setTimeout(() => anticipate(demo), 170);
    };
    card.onpointerleave = () => clearTimeout(intentTimer);
    card.onpointerdown = () => anticipate(demo);
    card.onfocus = () => anticipate(demo);
    posterObserver.observe(card);
    card.querySelector('strong').textContent = demo[lang];
    card.querySelector('small').textContent = demo.interaction?.[lang] || data.groups[demo.group][lang];
    if (forReview(demo)) {
      const note = document.createElement('span');
      note.className = 'review-note';
      note.textContent = tr('review') + ' · ' + demo.focus[lang];
      card.append(note);
    }
    card.querySelector('time').textContent = duration(demo);
    if (demo.width / demo.height > 2.5) card.classList.add('wide');
    card.onclick = () => openFilm(demo, Array.from(grid.children)
      .sort((a,b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft).map(c => c.demo));
    card.demo = demo;
    cards.append(card);
  }
  liquidIndex();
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
  const primary = [...new Set(Object.keys(data.groups).map(g => isFlexible(g) ? 'deformables' : g))];
  function makeFilter(group, name) {
    const b = button(name, () => {
      const atTop = gallery.getBoundingClientRect().top < 0;
      choose(group);
      if (atTop) gallery.scrollIntoView({ behavior: 'instant' });
    });
    b.dataset.group = group;
    return b;
  }
  $('.filters').setAttribute('aria-label', tr('gallery'));
  const failed = data.demos.filter(forReview).length;
  const reviewFilter = failed ? [makeFilter('review', tr('review') + ' · ' + failed)] : [];
  $('.filters').replaceChildren(makeFilter('all', tr('all')), ...reviewFilter, ...primary.map(g =>
    makeFilter(g, g === 'deformables' ? data.deformables[lang] : data.groups[g][lang])));
  $('.branches').setAttribute('aria-label', data.deformables[lang]);
  $('.branches').replaceChildren(makeFilter('deformables', tr('all')),
    ...data.deformables.children.map(g => makeFilter(g, data.groups[g][lang])));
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
// The axial reaction is signed along the outward normal of the socket.
// Samples share the presentation clock of all three encodings.
const readout = $('#contact');
let contactFrame;
function updateContact(seconds) {
  const trace = playlist[playing]?.contact;
  if (!trace || !player.open) return;
  const i = Math.max(0, Math.min(trace.depthMm.length - 1, Math.floor(seconds * trace.hz + 1e-5)));
  const force = trace.axialN[i];
  const direction = force > 0 ? '↑ ' : force < 0 ? '↓ ' : '';
  text('#travel', trace.depthMm[i].toFixed(1) + ' mm');
  text('#reaction', direction + Math.abs(force).toFixed(2) + ' N');
  $('#travelBar').value = trace.depthMm[i];
  $('#forceBar').value = Math.abs(force);
  readout.dataset.direction = force > 0 ? 'out' : force < 0 ? 'in' : '';
}
function stopContact() {
  if (contactFrame !== undefined) film.cancelVideoFrameCallback(contactFrame);
  contactFrame = undefined;
  readout.hidden = true;
}
function showContact(d) {
  stopContact();
  if (!d.contact) return;
  readout.hidden = false;
  const chapters = document.createElement('div');
  chapters.id = 'chapters';
  for (const [time, cn, en] of d.chapters) {
    const jump = button(lang === 'zh' ? cn : en, () => {
      film.currentTime = time;
      film.play().catch(() => setMessage('tap'));
    });
    jump.dataset.seek = time;
    chapters.append(jump);
  }
  readout.querySelector('#chapters')?.remove();
  readout.append(chapters);

  text('#travelLabel', lang === 'zh' ? '插入深度' : 'Depth');
  text('#reactionLabel', lang === 'zh' ? '簧片轴向力' : 'Clip force');
  $('#travelBar').max = d.contact.lengthMm;
  $('#forceBar').max = d.contact.scaleN;
  updateContact(0);
  if (film.requestVideoFrameCallback) {
    const frame = (_, meta) => {
      if (!player.open || readout.hidden) return;
      updateContact(meta.mediaTime);
      contactFrame = film.requestVideoFrameCallback(frame);
    };
    contactFrame = film.requestVideoFrameCallback(frame);
  }
}
film.addEventListener('seeked', () => updateContact(film.currentTime));
if (!film.requestVideoFrameCallback) film.addEventListener('timeupdate', () => updateContact(film.currentTime));
const inspection = $('#inspection');
function frameIndex(review) {
  return Math.max(0, Math.min(review.frames - 1, Math.floor(film.currentTime * review.fps + 1e-5)));
}
function showFrameNumber() {
  if (inspection.hidden) return;
  const { review } = playlist[playing];
  const label = (frameIndex(review) + 1) + ' / ' + review.frames;
  inspection.querySelector('output').textContent = label;
}
film.addEventListener('timeupdate', showFrameNumber);
film.addEventListener('seeked', showFrameNumber);

function setInspection(d) {
  inspection.hidden = !forReview(d);
  if (inspection.hidden) return;
  const r = d.review;
  function seek(index) {
    const i = Math.max(0, Math.min(index, r.frames - 1));
    film.pause();
    // Aim inside the sample to avoid rounding to the previous WebM timestamp.
    film.currentTime = (i + 0.5) / r.fps;
    showFrameNumber();
  }
  const jump = button(tr('inspect'), () => seek(r.frame));
  jump.id = 'inspectFrame';
  inspection.replaceChildren(jump, button(tr('backFrame'), () => seek(frameIndex(r) - 1)),
    document.createElement('output'), button(tr('forwardFrame'), () => seek(frameIndex(r) + 1)));
  showFrameNumber();
}
function showFilm(index, resume = 0) {
  clearTimeout(notice);
  playing = (index + playlist.length) % playlist.length;
  const d = playlist[playing];
  text('#playing', d[lang]);
  const focus = $('#focus');
  focus.textContent = d.focus?.[lang] || '';
  focus.hidden = !focus.textContent;
  if (d.alternate) {
    const change = button(d.alternate[lang], () => {
      const other = data.demos.find(item => item.id === d.alternate.id);
      let next = playlist.findIndex(item => item.id === other.id);
      if (next === -1) {
        // A material playlist or a search can contain just one of the views.
        playlist = playlist.slice();
        playlist[playing] = other;
        next = playing;
      }
      showFilm(next, film.currentTime);
    });
    change.id = 'otherView';
    focus.prepend(change);
  }

  film.setAttribute('aria-describedby', focus.hidden ? 'playing' : 'focus');
  sequence();
  $('#prev').disabled = $('#nextFilm').disabled = playlist.length < 2;
  film.style.aspectRatio = d.width + ' / ' + d.height;
  movie.start(d, resume);
  showContact(d);
  setInspection(d);
}
function openFilm(demo, list) {
  clearTimeout(intentTimer);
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
  const key = location.hash.slice(1).replace(/^(N9_04_U1[bcd]_.*)_gl$/, '$1');
  const demo = data.demos.find(d => d.id === key);
  if (key.startsWith('fluid_')) {
    const films = data.materials.map(liquidDemo);
    const selectedFilm = films.find(d => d.subject === key);
    if (selectedFilm) openFilm(selectedFilm, films);
  }
  if (key === 'architecture') openAbout();
  if (demo) {
    // A shared link can predate a change in the film's primary category.
    if (Object.hasOwn(data.groups, selected) && selected !== demo.group) choose(demo.group);
    openFilm(demo, results.includes(demo) ? results : data.demos);
  }
}
function setup(catalog) {
  data = catalog;
  const group = new URLSearchParams(location.search).get('group');
  if (group === 'deformables' || Object.hasOwn(data.groups, group) ||
      (group === 'review' && data.demos.some(forReview))) selected = group;
  featured = data.featured.map(id => data.demos.find(d => d.id === id));
  // A deep link should only download the requested clip.
  if (!data.demos.some(d => location.hash === '#' + d.id)) probe(featured[0]);
  setTimeout(enablePreview, 500);
  translate();
  $('#language').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; translate(); };
  $('#motion').onclick = () => { paused = !paused; previewReady = true; syncPreview(); };
  $('#watch').onpointerdown = () => anticipate(featured[current]);
  $('#watch').onclick = () => openFilm(featured[current], featured);
  $('#clear').onclick = () => { query.value = ''; choose('all'); };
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
    url.hash = playlist[playing].subject || playlist[playing].id;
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
        stopContact();
        movie.stop();
        loadPosters();
      }
      if (/^#(N9_|fluid_|architecture)/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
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
fetch('catalog.json?v=146').then(r => {
  if (!r.ok) throw Error(r.status);
  return r.json();
}).then(setup).catch(err => {
  console.error(err);
  statusLine.hidden = false;
  statusLine.replaceChildren(button(tr('error'), () => location.reload()));
});
