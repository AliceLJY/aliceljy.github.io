(function () {
  window.__siteAlive = true; // index.html 头部的兜底计时器看这个：没跑起来就把动效开关关掉
  var root = document.documentElement;
  var toggle = document.getElementById('theme-toggle');
  var repoCount = document.getElementById('public-repo-count');
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var motion = root.classList.contains('js-motion') && !reduced;

  /* ---------------- 深浅色切换：从按钮处圆形扩散（View Transitions；不支持或减少动态时直接切） ---------------- */
  function currentTheme() {
    var attr = root.getAttribute('data-theme');
    if (attr) return attr;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function syncLabel() {
    var dark = currentTheme() === 'dark';
    toggle.setAttribute('aria-label', dark ? '切换浅色模式' : '切换深色模式');
    toggle.setAttribute('aria-pressed', dark ? 'true' : 'false');
  }

  function applyTheme(next) {
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) { /* 忽略 */ }
    syncLabel();
  }

  toggle.addEventListener('click', function () {
    var next = currentTheme() === 'dark' ? 'light' : 'dark';
    if (reduced || typeof document.startViewTransition !== 'function') { applyTheme(next); return; }
    var r = toggle.getBoundingClientRect();
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    var radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.classList.add('vt-running');
    var vt = document.startViewTransition(function () { applyTheme(next); });
    vt.ready.then(function () {
      root.animate(
        { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 650, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' }
      );
    }).catch(function () { /* 动画起不来就当直接切了 */ });
    vt.finished.then(done, done);
    function done() { root.classList.remove('vt-running'); }
  });

  syncLabel();

  /* ---------------- 公开仓库数：实时读 GitHub；失败时显示兜底数并标「截至 日期」，不再显示「—」 ---------------- */
  if (repoCount) {
    var showFallback = function () {
      var n = repoCount.getAttribute('data-fallback');
      var d = repoCount.getAttribute('data-asof');
      try { /* 这台设备上次读到的数比写死的新，就用它 */
        var c = JSON.parse(localStorage.getItem('repoCount') || 'null');
        if (c && c.n > 0 && typeof c.d === 'string' && c.d > d) { n = c.n; d = c.d; }
      } catch (e) { /* 忽略 */ }
      repoCount.textContent = String(n);
      repoCount.title = 'GitHub 暂时没返回实时数，这是 ' + d + ' 的数';
      var note = document.createElement('small');
      note.className = 'stat-asof';
      note.textContent = '截至 ' + d;
      repoCount.parentNode.appendChild(note);
    };
    if (typeof fetch !== 'function') {
      showFallback();
    } else {
      /* 按仓库列表数非 fork 的，与 GitHub 首页口径一致（users 接口的 public_repos 会把 fork 算进去） */
      var countOwnRepos = function (page, acc) {
        return fetch('https://api.github.com/users/AliceLJY/repos?type=owner&per_page=100&page=' + page, {
          headers: { Accept: 'application/vnd.github+json' }
        })
          .then(function (response) {
            if (!response.ok) throw new Error('GitHub API ' + response.status);
            return response.json();
          })
          .then(function (repos) {
            if (!Array.isArray(repos)) throw new Error('GitHub API shape');
            var next = acc + repos.filter(function (r) { return !r.fork; }).length;
            return repos.length === 100 && page < 5 ? countOwnRepos(page + 1, next) : next;
          });
      };
      countOwnRepos(1, 0)
        .then(function (count) {
          if (!(count > 0)) throw new Error('GitHub API empty');
          repoCount.textContent = String(count);
          try { localStorage.setItem('repoCount', JSON.stringify({ n: count, d: new Date().toISOString().slice(0, 10) })); } catch (e) { /* 忽略 */ }
        })
        .catch(showFallback);
    }
  }

  /* ---------------- 签名技法：手绘圈注 ----------------
     [data-mark="circle|underline"] 的字旁边生成一笔带抖动的马克笔线，滚到时按顺序画出。
     抖动用固定种子，每次打开同一个样子；脚本不跑时什么都不画，文字照常。 */
  var marks = [].slice.call(document.querySelectorAll('[data-mark]'));
  var PAD = 16;

  function rng(seed) {
    return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  }

  function curve(pts) { /* Catmull-Rom 转三次贝塞尔，笔画顺滑 */
    var d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += ' C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + ' ' + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) +
        ' ' + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + ' ' + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) +
        ' ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
    }
    return d;
  }

  function strokes(kind, w, h, rand) {
    var out = [];
    if (kind === 'circle') { /* 一圈多一点，起笔在左上，略微螺旋，像随手圈的 */
      var cx = PAD + w / 2, cy = PAD + h / 2, rx = w / 2 + 8, ry = h * 0.34 + 4, n = 36, turn = 1.12; /* 行高比字形高，按字形收紧 */
      var a0 = Math.PI * (1.05 + rand() * 0.2), pts = [];
      for (var i = 0; i <= n; i++) {
        var k = i / n, a = a0 + k * turn * Math.PI * 2, j = 1 + (rand() - 0.5) * 0.07 + k * 0.06;
        pts.push([cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j]);
      }
      out.push(curve(pts));
    } else { /* 下划线：去一笔、回一笔，中间微微下垂 */
      for (var s = 0; s < 2; s++) {
        var y = PAD + h + 1 + s * 5, x0 = PAD - 4 + rand() * 4, x1 = PAD + w + 2 - rand() * 6, line = [];
        for (var m = 0; m <= 6; m++) {
          var t = m / 6, x = s ? x1 - (x1 - x0 - 6) * t : x0 + (x1 - x0) * t;
          line.push([x, y + Math.sin(t * Math.PI) * (s ? -1.5 : 2) + (rand() - 0.5) * 1.6]);
        }
        out.push(curve(line));
      }
    }
    return out;
  }

  function build(el, idx, drawn) {
    var old = el.querySelector(':scope > .rough');
    if (old) old.remove();
    var w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h) return null;
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'rough');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', w + PAD * 2);
    svg.setAttribute('height', h + PAD * 2);
    svg.style.left = svg.style.top = -PAD + 'px';
    var paths = strokes(el.getAttribute('data-mark'), w, h, rng(idx * 7919 + 17)).map(function (d, i) {
      var p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
      if (!drawn) {
        var len = Math.ceil(p.getTotalLength()) + 2;
        p.style.strokeDasharray = len + ' ' + len;
        p.style.strokeDashoffset = String(len);
        p.style.transitionDelay = (i * 0.45) + 's';
      }
      return p;
    });
    el.appendChild(svg);
    return paths;
  }

  function draw(paths) {
    paths.forEach(function (p) { p.style.strokeDashoffset = '0'; });
  }

  var isDrawn = marks.map(function () { return !motion; });
  var built = marks.map(function (el, i) { return build(el, i, isDrawn[i]); });
  function drawAt(i) { isDrawn[i] = true; if (built[i]) draw(built[i]); }

  if (motion && 'IntersectionObserver' in window) {
    var queue = 0;
    var markIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        markIO.unobserve(e.target);
        var i = marks.indexOf(e.target);
        queue++; /* 同时进屏的几处依次画，间隔 0.55 秒；先等卡片和标题笔刷落定 */
        setTimeout(function () { drawAt(i); queue--; }, 450 + (queue - 1) * 550);
      });
    }, { threshold: 1, rootMargin: '0px 0px -10% 0px' });
    marks.forEach(function (el) { markIO.observe(el); });
  } else {
    marks.forEach(function (el, i) { drawAt(i); });
  }

  var resizeTimer;
  window.addEventListener('resize', function () { /* 宽度变了重新量，直接给画好的终态 */
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      marks.forEach(function (el, i) { built[i] = build(el, i, isDrawn[i]); }); /* 还没轮到画的，留给滚动去画 */
    }, 160);
  });

  /* ---------------- 卡片滚到时轻轻进场（第一屏的不藏；卡内小格依次跟上） ---------------- */
  if (motion && 'IntersectionObserver' in window) {
    var cards = [].slice.call(document.querySelectorAll('main .card'));
    var cardIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('is-in');
        cardIO.unobserve(e.target);
      });
    }, { threshold: 0.06, rootMargin: '0px 0px -6% 0px' });
    cards.forEach(function (card) {
      [].slice.call(card.querySelectorAll('.mypart-list > li, .vid-grid > li, .timeline > li, .oss-list > li, .proj-list > li'))
        .forEach(function (li, i) { li.style.setProperty('--i', String(i)); });
      if (card.getBoundingClientRect().top < window.innerHeight * 0.94) {
        card.classList.add('is-in');
      } else {
        card.classList.add('reveal');
        cardIO.observe(card);
      }
    });
    window.addEventListener('beforeprint', function () {
      cards.forEach(function (c) { c.classList.add('is-in'); });
      marks.forEach(function (el, i) { drawAt(i); });
    });
  }

  /* ---------------- 玩具架飘带：playground 小游戏封面慢慢飘过，每次随机挑，点哪张进哪个 ----------------
     名单从 playground 首页的小游戏栏实时读（她加新游戏，这里自动带上）；3 秒读不到或少于 4 个，就用 HTML 里写死的那份。 */
  var drift = document.getElementById('toy-drift');
  if (drift) {
    var PG = 'https://play.aliceljy.xyz/';
    var track = drift.querySelector('.toy-track');
    var PICK = 9, SPEED = 28; /* 一次挑几张；每秒飘多少像素 */
    var fallback = [].map.call(track.querySelectorAll('a'), function (a) {
      var img = a.querySelector('img');
      return { href: a.href, name: img.alt, cover: img.src };
    });
    var shuffle = function (list) {
      list = list.slice();
      for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
      return list;
    };
    /* 和 playground 首页自己配封面的规则一致：data-cover 优先；本站其他 Pages 取仓名；GitHub 等外链没有封面，跳过；站内取第一段目录名 */
    var readGames = function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      return [].map.call(doc.querySelectorAll('section[data-key="games"] a.card'), function (a) {
        var h = a.getAttribute('href') || '', nameEl = a.querySelector('.name'), cover = a.getAttribute('data-cover');
        var m = /^https:\/\/aliceljy\.github\.io\/([^\/]+)/.exec(h) || /^https:\/\/(?!play\.)([a-z0-9-]+)\.aliceljy\.xyz\//.exec(h); /* 2026-12-20 起其他项目页在 <仓名>.aliceljy.xyz */
        if (!cover) cover = m ? 'covers/' + m[1] + '.webp' : (/^https?:/.test(h) ? '' : 'covers/' + h.replace(/\/.*$/, '') + '.webp');
        return {
          href: /^https?:/.test(h) ? h : PG + h,
          name: nameEl && nameEl.firstChild ? nameEl.firstChild.textContent.trim() : '',
          cover: !cover ? '' : /^https?:/.test(cover) ? cover : PG + cover
        };
      }).filter(function (g) { return g.href && g.name && g.cover; });
    };
    var item = function (g, copy) {
      var li = document.createElement('li'), a = document.createElement('a');
      var img = document.createElement('img'), cap = document.createElement('span');
      a.href = g.href; a.target = '_blank'; a.rel = 'noopener';
      img.src = g.cover; img.alt = copy ? '' : g.name; img.width = 640; img.height = 480; img.decoding = 'async';
      img.onerror = function () { li.classList.add('no-cover'); };
      cap.className = 'toy-name'; cap.textContent = g.name;
      if (copy) { li.setAttribute('aria-hidden', 'true'); a.tabIndex = -1; } /* 为无缝循环复制的那几份，读屏和 Tab 都跳过 */
      a.appendChild(img); a.appendChild(cap); li.appendChild(a);
      return li;
    };

    var anim = null, picks = [], hover = false, held = false, focused = false, seen = true, releaseTimer;
    var sync = function () {
      if (!anim) return;
      if (hover || held || focused || !seen) anim.pause(); else anim.play();
    };
    var lay = function () {
      if (anim) { anim.cancel(); anim = null; }
      track.textContent = '';
      picks.forEach(function (g) { track.appendChild(item(g, false)); });
      if (!motion || typeof track.animate !== 'function' || picks.length < 2) { drift.classList.remove('is-drifting'); return; }
      picks.forEach(function (g) { track.appendChild(item(g, true)); });
      var period = track.children[picks.length].offsetLeft - track.children[0].offsetLeft; /* 一整份的宽度，含间距 */
      while (track.scrollWidth < period + drift.clientWidth + 40) picks.forEach(function (g) { track.appendChild(item(g, true)); });
      drift.classList.add('is-drifting');
      anim = track.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(' + (-period) + 'px)' }],
        { duration: period / SPEED * 1000, iterations: Infinity });
      sync();
    };
    var build = function (list, source) {
      drift.setAttribute('data-source', source);
      picks = shuffle(list).slice(0, PICK);
      lay();
    };
    var gamesP = null;
    var games = function () { /* 只读一次，飘带和飘窗共用；失败就是写死的那份 */
      if (!gamesP) {
        var live = typeof fetch !== 'function' ? Promise.reject(new Error('no fetch')) : Promise.race([
          fetch(PG).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }),
          new Promise(function (_, reject) { setTimeout(function () { reject(new Error('timeout')); }, 3000); })
        ]).then(readGames).then(function (list) { if (list.length < 4) throw new Error('too few'); return list; });
        gamesP = live.then(function (list) { return { list: list, source: 'live' }; },
          function () { return { list: fallback, source: 'fallback' }; });
      }
      return gamesP;
    };
    var load = function () { games().then(function (r) { build(r.list, r.source); }); };

    /* 碰上就停：鼠标移上去、手指按住（松手 2.5 秒后再飘）、键盘焦点进来；滚出视口也停，省电 */
    drift.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { hover = true; sync(); } });
    drift.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { hover = false; sync(); } });
    drift.addEventListener('pointerdown', function () { held = true; clearTimeout(releaseTimer); sync(); });
    var release = function () { clearTimeout(releaseTimer); releaseTimer = setTimeout(function () { held = false; sync(); }, 2500); };
    drift.addEventListener('pointerup', release);
    drift.addEventListener('pointercancel', release);
    drift.addEventListener('focusin', function () { focused = true; sync(); });
    drift.addEventListener('focusout', function () { focused = false; sync(); });
    var lastW = drift.clientWidth, layTimer;
    window.addEventListener('resize', function () {
      clearTimeout(layTimer);
      layTimer = setTimeout(function () { if (picks.length && drift.clientWidth !== lastW) { lastW = drift.clientWidth; lay(); } }, 200);
    });

    if ('IntersectionObserver' in window) {
      var started = false;
      new IntersectionObserver(function (entries) {
        seen = entries[0].isIntersecting;
        if (seen && !started) { started = true; load(); } /* 快滚到了再去读名单，不白占首屏的流量 */
        sync();
      }, { rootMargin: '300px 0px' }).observe(drift);
    } else {
      load();
    }

    /* ---------------- 古早飘窗：一个小游戏封面在屏幕里慢慢飘、碰边反弹，点它进游戏 ----------------
       Alice 12-10：「我要的是那种古早页面有一个图片飞过来，一点进去就是网站的那种」。
       打开 3 秒后从左边飞进来；电脑约 80px/秒、手机约 50px/秒；鼠标碰上、手指按住（松手 2.5 秒后再飘）、键盘焦点进来都停；
       每 14 秒翻面换一个游戏；× 关掉后这次浏览不再出现。减少动态时不出现（个人卡底下的飘带就是静止版）。 */
    var flyer = document.getElementById('flyer');
    var flyerClosed = false;
    try { flyerClosed = sessionStorage.getItem('flyer-closed') === '1'; } catch (e) { /* 忽略 */ }
    if (flyer && motion && !flyerClosed && typeof window.requestAnimationFrame === 'function') {
      var fLink = flyer.querySelector('.flyer-link'), fImg = flyer.querySelector('img'), fName = flyer.querySelector('.flyer-name');
      var fx = 0, fy = 0, fvx = 0, fvy = 0, entering = true, fLast = 0, fRaf = 0, fSwap = 0, fRelease = 0;
      var fHover = false, fHeld = false, fFocus = false, deck = [], at = -1;
      var stopped = function () { return fHover || fHeld || fFocus; };
      var showGame = function (g) {
        fLink.href = g.href; fImg.src = g.cover; fImg.alt = g.name; fName.textContent = g.name;
        fLink.setAttribute('aria-label', '去玩「' + g.name + '」（新标签页打开）');
        flyer.setAttribute('data-game', g.href);
      };
      var nextGame = function () { at = (at + 1) % deck.length; return deck[at]; };
      var step = function (t) {
        var dt = fLast ? Math.min(0.05, (t - fLast) / 1000) : 0;
        fLast = t;
        if (!stopped()) {
          var W = document.documentElement.clientWidth, H = window.innerHeight, w = flyer.offsetWidth, h = flyer.offsetHeight;
          fx += fvx * dt; fy += fvy * dt;
          if (entering && fx >= 0) entering = false; /* 先从左边外面飞进来，进了屏幕才开始在左边反弹 */
          if (!entering && fx < 0) { fx = 0; fvx = Math.abs(fvx); }
          if (fx > W - w) { fx = Math.max(0, W - w); fvx = -Math.abs(fvx); }
          if (fy < 0) { fy = 0; fvy = Math.abs(fvy); }
          if (fy > H - h) { fy = Math.max(0, H - h); fvy = -Math.abs(fvy); }
          flyer.style.transform = 'translate3d(' + fx.toFixed(1) + 'px,' + fy.toFixed(1) + 'px,0)';
        }
        fRaf = requestAnimationFrame(step);
      };
      var launch = function (r) {
        deck = shuffle(r.list);
        if (!deck.length) return;
        showGame(nextGame());
        flyer.setAttribute('data-source', r.source);
        flyer.hidden = false;
        var W = document.documentElement.clientWidth, H = window.innerHeight, w = flyer.offsetWidth, h = flyer.offsetHeight;
        var speed = W <= 680 ? 50 : 80, ang = (20 + Math.random() * 30) * Math.PI / 180;
        fx = -w;
        fy = Math.max(0, Math.min(H - h, H * (0.15 + Math.random() * 0.4)));
        fvx = speed * Math.cos(ang);
        fvy = speed * Math.sin(ang) * (Math.random() < 0.5 ? -1 : 1);
        flyer.style.transform = 'translate3d(' + fx + 'px,' + fy + 'px,0)';
        fRaf = requestAnimationFrame(step);
        fSwap = setInterval(function () {
          if (stopped() || deck.length < 2) return;
          flyer.classList.remove('is-flip');
          void flyer.offsetWidth;
          flyer.classList.add('is-flip');
          setTimeout(function () { if (!stopped()) showGame(nextGame()); }, 180); /* 翻到侧面那一下换图 */
        }, 14000);
      };
      flyer.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') fHover = true; });
      flyer.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') fHover = false; });
      flyer.addEventListener('pointerdown', function () { fHeld = true; clearTimeout(fRelease); });
      var fUp = function () { clearTimeout(fRelease); fRelease = setTimeout(function () { fHeld = false; }, 2500); };
      flyer.addEventListener('pointerup', fUp);
      flyer.addEventListener('pointercancel', fUp);
      flyer.addEventListener('focusin', function () { fFocus = true; });
      flyer.addEventListener('focusout', function () { fFocus = false; });
      flyer.querySelector('.flyer-close').addEventListener('click', function () {
        cancelAnimationFrame(fRaf); clearInterval(fSwap);
        flyer.hidden = true;
        try { sessionStorage.setItem('flyer-closed', '1'); } catch (e) { /* 忽略 */ }
      });
      setTimeout(function () { games().then(launch); }, 3000);
    }
  }

  /* ---------------- 撸铁猫：贴屏幕右边探头；按广州时间作息，深夜在睡；点一下蹦出来做个动作、说句话 ---------------- */
  var cat = document.getElementById('cat');
  if (cat && !cat.hidden) {
    var peek = cat.querySelector('.cat-peek');
    var pop = cat.querySelector('.cat-pop');
    var say = cat.querySelector('.cat-say');
    var LINES = {
      coffee: ['早，先喝口咖啡。', '第二杯了，别告诉别人。'],
      type: ['在写代码。准确说：我说，Claude 写。', '别戳啦，这行马上写完。', '今天又给别人的项目提了个 PR。'],
      stretch: ['坐久了，伸个懒腰。', '起来动动，AI 们接着干。'],
      lift: ['再来一组！', '今天练手臂，明天还练手臂。'],
      sleep: ['呼……（翻了个身）', '嗯？几点了……再睡会儿。', '夜班归 Telegram 桥，我睡了。']
    };

    /* 广州是 UTC+8、没有夏令时，直接加 8 小时，不依赖访客自己的时区 */
    var gzHour = function () { return (new Date().getUTCHours() + 8) % 24; };
    var moodAt = function (h) {
      if (h < 7) return 'sleep';
      if (h < 9) return 'coffee';
      if (h < 12) return 'type';
      if (h < 14) return 'stretch';
      if (h < 18) return 'type';
      if (h < 21) return 'lift';
      if (h < 23) return 'type';
      return 'stretch';
    };
    var mood = '';
    var applyMood = function () {
      var m = moodAt(gzHour());
      if (m === mood) return;
      mood = m;
      cat.setAttribute('data-mood', m);
      cat.setAttribute('data-state', m === 'sleep' ? 'sleep' : 'awake');
      if (m !== 'sleep') pop.src = 'assets/cat/pop-' + m + '.webp'; /* 先换好，点的时候不闪 */
    };
    applyMood();
    setInterval(applyMood, 60000);

    var said = {}, talkTimer, popTimer;
    var talk = function (text) {
      say.textContent = text;
      say.classList.add('is-on');
      clearTimeout(talkTimer);
      talkTimer = setTimeout(function () { say.classList.remove('is-on'); }, 2700);
    };
    peek.addEventListener('click', function () {
      var lines = LINES[mood];
      var i = (said[mood] || 0) % lines.length;
      said[mood] = i + 1;
      cat.classList.remove('is-squish');
      void peek.offsetWidth; /* 重新触发挤压回弹 */
      cat.classList.add('is-squish');
      clearTimeout(popTimer);
      if (mood === 'sleep') { /* 半醒：睁眼嘟囔一句，又睡回去 */
        cat.setAttribute('data-state', 'awake');
        talk(lines[i]);
        popTimer = setTimeout(function () { if (mood === 'sleep') cat.setAttribute('data-state', 'sleep'); }, 3000);
        return;
      }
      cat.classList.add('is-popping');
      talk(lines[i]);
      popTimer = setTimeout(function () { cat.classList.remove('is-popping'); }, 2800);
    });

    if (motion) {
      /* 第一屏画好以后从屏幕外探头滑进来；之后每隔几秒眨眼，十几秒缩回去一下再探出来 */
      setTimeout(function () { cat.classList.add('is-ready'); }, 900);
      var idle = function () { return cat.getAttribute('data-state') === 'awake' && !cat.classList.contains('is-popping'); };
      var blink = function () {
        setTimeout(function () {
          if (idle()) {
            cat.setAttribute('data-blink', '');
            setTimeout(function () { cat.removeAttribute('data-blink'); }, 150);
          }
          blink();
        }, 2600 + Math.random() * 3600);
      };
      var duck = function () {
        setTimeout(function () {
          if (idle() && !peek.matches(':hover')) {
            cat.classList.add('is-ducking');
            setTimeout(function () { cat.classList.remove('is-ducking'); }, 1300 + Math.random() * 1500);
          }
          duck();
        }, 12000 + Math.random() * 9000);
      };
      blink();
      duck();
    } else {
      cat.classList.add('is-ready');
    }
  }

  /* iOS Safari 要有触摸监听，贴纸按下的 :active 回弹才会出现 */
  document.addEventListener('touchstart', function () {}, { passive: true });
})();
