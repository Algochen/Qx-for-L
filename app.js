(() => {
  "use strict";

  const content = window.QIXI_CONTENT;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const pad = (value) => String(value).padStart(2, "0");
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const storage = {
    get(key, fallback) {
      try {
        const value = localStorage.getItem(`qixi:${key}`);
        return value === null ? fallback : JSON.parse(value);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try { localStorage.setItem(`qixi:${key}`, JSON.stringify(value)); } catch { /* private mode */ }
    },
  };

  let toastTimer;
  function toast(message, duration = 2600) {
    const node = $("#toast");
    node.textContent = message;
    node.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("is-visible"), duration);
  }

  function haptic(pattern = 9) {
    if (navigator.vibrate) navigator.vibrate(pattern);
  }

  function setText(selector, text) {
    const node = $(selector);
    if (node) node.textContent = text;
  }

  function markStoryProgress(key) {
    const progress = { constellation: false, letter: false, pet: false, ...storage.get("storyProgressV2", {}) };
    if (progress[key]) return;
    progress[key] = true;
    storage.set("storyProgressV2", progress);
    document.dispatchEvent(new CustomEvent("qixi:story-progress", { detail: progress }));
  }

  function localDayDifference(from, to = new Date()) {
    const start = new Date(from);
    const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const endDay = new Date(to.getFullYear(), to.getMonth(), to.getDate());
    return Math.max(0, Math.floor((endDay - startDay) / 86400000));
  }

  function initContent() {
    setText("#hero-eyebrow", content.hero.eyebrow);
    setText("#hero-name", content.hero.title);
    setText("#hero-lead", content.hero.lead);
    $("#hero-image").src = content.hero.image;

    setText("#known-days", localDayDifference(content.dates.firstContact).toLocaleString("zh-CN"));
    setText("#love-days", localDayDifference(content.dates.together).toLocaleString("zh-CN"));

    renderTimeline();
    renderGallery();
    renderPlace(content.places[0].id);
    renderPortraits();
    renderLetter();
    renderFuture();
    initRelationshipPoem();
    initCapsule();
    updateCountdown();
    setInterval(updateCountdown, 1000);
  }

  function initRelationshipPoem() {
    const section = $("#relationship-poem");
    if (!section) return;
    const values = [
      { node: $("#poem-known-days"), value: localDayDifference(content.dates.firstContact) },
      { node: $("#poem-love-days"), value: localDayDifference(content.dates.together) },
    ];
    const reveal = new IntersectionObserver((entries, observer) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      const duration = document.body.classList.contains("reduce-motion") ? 0 : 1500;
      const started = performance.now();
      const animate = (now) => {
        const progress = duration ? clamp((now - started) / duration, 0, 1) : 1;
        const eased = 1 - Math.pow(1 - progress, 4);
        values.forEach(({ node, value }) => { node.textContent = Math.round(value * eased).toLocaleString("zh-CN"); });
        if (progress < 1) requestAnimationFrame(animate);
      };
      requestAnimationFrame(animate);
      section.classList.add("is-counting");
      observer.disconnect();
    }, { threshold: .32 });
    reveal.observe(section);
  }

  function initGate() {
    const gate = $("#gate");
    const form = $("#gate-form");
    const input = $("#anniversary-code");
    const startButton = $("#gate-start");
    const skipButton = $("#gate-skip");
    const formedName = $("#gate-formed-name");
    const canvas = $("#gate-name-canvas");
    const ctx = canvas.getContext("2d");
    const preview = new URLSearchParams(location.search).has("preview");
    let particles = [];
    let formationFrame = 0;
    let formationFinished = false;

    function resizeNameCanvas() {
      const ratio = Math.min(devicePixelRatio || 1, 1.7);
      canvas.width = innerWidth * ratio;
      canvas.height = innerHeight * ratio;
      canvas.style.width = `${innerWidth}px`;
      canvas.style.height = `${innerHeight}px`;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function buildNameParticles() {
      resizeNameCanvas();
      const sample = document.createElement("canvas");
      const sampleCtx = sample.getContext("2d", { willReadFrequently: true });
      const width = Math.min(960, Math.max(320, innerWidth - 32));
      const height = Math.min(360, Math.max(220, innerHeight * 0.42));
      sample.width = width;
      sample.height = height;
      const fontSize = Math.min(176, width / 4.15);
      sampleCtx.font = `600 ${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`;
      sampleCtx.textAlign = "center";
      sampleCtx.textBaseline = "middle";
      sampleCtx.fillStyle = "#fff";
      sampleCtx.fillText(content.people.to, width / 2, height / 2);
      const pixels = sampleCtx.getImageData(0, 0, width, height).data;
      const candidates = [];
      const step = innerWidth < 600 ? 9 : 7;
      for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
          if (pixels[(y * width + x) * 4 + 3] > 120) candidates.push({ x, y });
        }
      }
      const limit = document.body.classList.contains("reduce-motion") ? 140 : (innerWidth < 600 ? 260 : 480);
      const stride = Math.max(1, Math.floor(candidates.length / limit));
      const offsetX = (innerWidth - width) / 2;
      const offsetY = innerHeight * 0.49 - height / 2;
      particles = candidates.filter((_, index) => index % stride === 0).slice(0, limit).map((target, index) => {
        const edge = index % 4;
        const starts = [
          { x: Math.random() * innerWidth, y: -30 },
          { x: innerWidth + 30, y: Math.random() * innerHeight },
          { x: Math.random() * innerWidth, y: innerHeight + 30 },
          { x: -30, y: Math.random() * innerHeight },
        ];
        return { ...starts[edge], tx: target.x + offsetX, ty: target.y + offsetY, delay: Math.random() * 0.28, size: Math.random() * 1.7 + 0.7 };
      });
    }

    function drawFormation(progress) {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      particles.forEach((particle) => {
        const value = clamp((progress - particle.delay) / (1 - particle.delay), 0, 1);
        const eased = 1 - Math.pow(1 - value, 4);
        const x = particle.x + (particle.tx - particle.x) * eased;
        const y = particle.y + (particle.ty - particle.y) * eased;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, particle.size * 5);
        glow.addColorStop(0, `rgba(255,249,225,${0.95 * value})`);
        glow.addColorStop(.35, `rgba(229,201,138,${0.62 * value})`);
        glow.addColorStop(1, "rgba(229,201,138,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, particle.size * 5, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    function finishFormation() {
      if (formationFinished) return;
      formationFinished = true;
      cancelAnimationFrame(formationFrame);
      drawFormation(1);
      gate.classList.remove("is-forming");
      gate.classList.add("is-password");
      formedName.setAttribute("aria-hidden", "false");
      setText("#gate-music-status", $("#audio")?.paused ? "音乐已准备好，轻触播放器即可继续" : "音乐正在为你播放");
      setTimeout(() => input.focus({ preventScroll: true }), 500);
    }

    function beginFormation() {
      if (!gate.classList.contains("is-intro")) return;
      gate.classList.remove("is-intro");
      gate.classList.add("is-forming");
      startButton.disabled = true;
      buildNameParticles();
      const musicPromise = window.qixiMusicStart?.();
      Promise.resolve(musicPromise).then((playing) => {
        setText("#gate-music-status", playing ? "音乐渐渐响起" : "音乐已准备好，轻触播放器即可继续");
      });
      const started = performance.now();
      const duration = document.body.classList.contains("reduce-motion") ? 900 : 3600;
      const animate = (now) => {
        const progress = clamp((now - started) / duration, 0, 1);
        drawFormation(progress);
        if (progress < 1) formationFrame = requestAnimationFrame(animate);
        else finishFormation();
      };
      formationFrame = requestAnimationFrame(animate);
    }

    function unlock(instant = false) {
      if (instant) gate.style.display = "none";
      else gate.classList.add("is-opening");
      document.body.classList.remove("is-locked");
      sessionStorage.setItem("qixi:opened", "yes");
      setTimeout(() => {
        gate.hidden = true;
        $("#hero-name").focus?.({ preventScroll: true });
        dispatchEvent(new Event("qixi:unlocked"));
      }, instant ? 0 : 1050);
    }

    if (preview || sessionStorage.getItem("qixi:opened") === "yes") unlock(true);

    startButton.addEventListener("click", beginFormation);
    skipButton.addEventListener("click", finishFormation);

    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "").slice(0, 4);
      form.classList.remove("is-error");
      setText("#gate-message", "从一个属于我们的日期开始");
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (input.value === "1115") {
        haptic([12, 45, 18]);
        setText("#gate-message", "欢迎回来，晓玲。");
        unlock();
      } else {
        form.classList.remove("is-error");
        requestAnimationFrame(() => form.classList.add("is-error"));
        setText("#gate-message", "再想想，我们是在哪一天决定相爱的？");
        input.select();
        haptic(20);
      }
    });
    addEventListener("resize", () => {
      if (gate.classList.contains("is-forming")) buildNameParticles();
    }, { passive: true });
  }

  function updateCountdown() {
    let target = new Date(content.dates.nextAnniversary);
    const now = new Date();
    if (target <= now) {
      target = new Date(now.getFullYear(), 10, 15);
      if (target <= now) target.setFullYear(target.getFullYear() + 1);
    }
    const distance = target - now;
    const yearStart = new Date(target.getFullYear() - 1, 10, 15);
    const yearSpan = target - yearStart;
    const elapsed = clamp((now - yearStart) / yearSpan, 0, 1);
    const ring = $("#anniversary-progress-ring");
    if (ring) ring.style.strokeDashoffset = String(666 - 666 * elapsed);
    setText("#anniversary-year", target.getFullYear());
    const values = [
      [Math.floor(distance / 86400000), "天"],
      [Math.floor(distance / 3600000) % 24, "时"],
      [Math.floor(distance / 60000) % 60, "分"],
      [Math.floor(distance / 1000) % 60, "秒"],
    ];
    $("#anniversary-countdown").innerHTML = values
      .map(([value, unit]) => `<i><b>${pad(value)}</b><em>${unit}</em></i>`)
      .join("");
  }

  function initAnniversaryEffects() {
    const canvas = $("#anniversary-dust");
    const host = $(".anniversary-dial");
    if (!canvas || !host) return;
    const ctx = canvas.getContext("2d");
    let dust = [];
    let raf = 0;
    let last = performance.now();
    let pointer = { x: 0, y: 0 };

    function resize() {
      const rect = host.getBoundingClientRect();
      const ratio = Math.min(devicePixelRatio || 1, 1.7);
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = innerWidth < 600 ? 22 : 34;
      dust = Array.from({ length: count }, (_, index) => ({
        x: Math.random() * rect.width,
        y: Math.random() * rect.height,
        r: index % 7 === 0 ? 1.35 : Math.random() * .8 + .25,
        a: Math.random() * .32 + .12,
        vx: (Math.random() - .5) * .018,
        vy: -(Math.random() * .018 + .006),
        phase: Math.random() * Math.PI * 2,
      }));
    }

    function draw(now) {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const reduced = document.body.classList.contains("reduce-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches;
      const delta = Math.min(40, now - last);
      last = now;
      ctx.clearRect(0, 0, width, height);
      dust.forEach((particle, index) => {
        if (!reduced) {
          particle.x += particle.vx * delta;
          particle.y += particle.vy * delta;
          if (particle.y < -8) particle.y = height + 8;
          if (particle.x < -8) particle.x = width + 8;
          if (particle.x > width + 8) particle.x = -8;
        }
        const shimmer = .72 + Math.sin(now * .00055 + particle.phase + index * .15) * .28;
        const px = particle.x + pointer.x * (index % 3 + 1) * .004;
        const py = particle.y + pointer.y * (index % 3 + 1) * .004;
        const glow = ctx.createRadialGradient(px, py, 0, px, py, particle.r * 5);
        glow.addColorStop(0, `rgba(229,201,138,${particle.a * shimmer})`);
        glow.addColorStop(1, "rgba(229,201,138,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, particle.r * 5, 0, Math.PI * 2);
        ctx.fill();
      });
      raf = requestAnimationFrame(draw);
    }

    host.addEventListener("pointermove", (event) => {
      const rect = host.getBoundingClientRect();
      pointer = { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
    }, { passive: true });
    host.addEventListener("pointerleave", () => { pointer = { x: 0, y: 0 }; });
    addEventListener("resize", resize, { passive: true });
    document.addEventListener("visibilitychange", () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(draw); }
    });
    resize();
    raf = requestAnimationFrame(draw);
  }

  function renderTimeline() {
    $("#timeline-list").innerHTML = content.timeline.map((item, index) => `
      <article class="timeline-item reveal${[5, 7].includes(index) ? " is-milestone" : ""}" style="--timeline-order:${index}">
        <figure class="timeline-media">
          <img src="${item.image}" alt="${item.label}：${item.title}" loading="lazy" decoding="async" style="object-position:${item.position || "50% 50%"}">
        </figure>
        <div class="timeline-copy">
          <b class="timeline-number">${pad(index + 1)}</b>
          <time datetime="${item.date.replaceAll(".", "-")}">${item.date}</time>
          <span>${item.label}</span>
          <h3>${item.title}</h3>
          <p>${item.text}</p>
        </div>
      </article>`).join("");
  }

  let galleryItems = [];
  let visibleGallery = [];
  let galleryIndex = 0;
  let activeFilter = "all";
  let galleryFrame = 0;
  let galleryElapsed = 0;
  let galleryLastFrame = 0;
  let galleryUserPaused = false;
  let galleryHoverPaused = false;
  let galleryBackdropFront = 0;
  let galleryIdleTimer = 0;
  let galleryRestartTimer = 0;
  let galleryRestarting = false;

  function derivePoster(path) {
    const name = path.split("/").pop().replace(/\.mp4$/i, ".jpg");
    return `assets/posters/${name}`;
  }

  function galleryDate(path) {
    return path.split("/").pop().match(/\d{4}\.\d{2}(?:\.\d{2})?/)?.[0] || "与你有关的日常";
  }

  function galleryChapter(item) {
    const date = galleryDate(item.src);
    if (date < "2026.03") return "靠近的开始";
    if (date < "2026.06") return "一起吃饭，也一起牵手";
    return "盛夏里，我们仍在并肩";
  }

  function showGalleryHud() {
    const experience = $("#gallery-experience");
    if (!experience) return;
    experience.classList.remove("is-idle");
    clearTimeout(galleryIdleTimer);
    galleryIdleTimer = setTimeout(() => {
      if (!experience.matches(":focus-within")) experience.classList.add("is-idle");
    }, 2600);
  }

  function renderGallery() {
    galleryItems = [
      ...content.gallery.photos.map((src) => ({ type: "photo", src })),
      ...content.gallery.videos.map((src) => ({ type: "video", src, poster: derivePoster(src) })),
    ].sort((a, b) => galleryDate(a.src).localeCompare(galleryDate(b.src), "zh-CN") || a.type.localeCompare(b.type));
    applyGalleryFilter("all");

    $$("[data-filter]").forEach((button) => button.addEventListener("click", () => {
      $$("[data-filter]").forEach((node) => node.classList.toggle("is-active", node === button));
      applyGalleryFilter(button.dataset.filter);
    }));

    $("#gallery-prev").addEventListener("click", () => shiftGallery(-1));
    $("#gallery-next").addEventListener("click", () => shiftGallery(1));
    $("#gallery-play").addEventListener("click", () => {
      galleryUserPaused = !galleryUserPaused;
      syncGalleryPlayback();
    });

    let pointerStart = null;
    const stage = $(".gallery-stage");
    stage.addEventListener("pointerdown", (event) => { pointerStart = event.clientX; });
    stage.addEventListener("pointerup", (event) => {
      if (pointerStart === null) return;
      const distance = event.clientX - pointerStart;
      if (Math.abs(distance) > 45) shiftGallery(distance > 0 ? -1 : 1);
      pointerStart = null;
    });
    stage.addEventListener("pointermove", showGalleryHud, { passive: true });
    stage.addEventListener("pointerdown", showGalleryHud, { passive: true });
    stage.addEventListener("focusin", showGalleryHud);
    stage.addEventListener("focusout", () => setTimeout(showGalleryHud, 0));
    document.addEventListener("visibilitychange", syncGalleryPlayback);
    addEventListener("qixi:unlocked", syncGalleryPlayback);
    galleryLastFrame = performance.now();
    galleryFrame = requestAnimationFrame(runGalleryAutoplay);
    showGalleryHud();
  }

  function applyGalleryFilter(filter) {
    activeFilter = filter;
    visibleGallery = filter === "all" ? galleryItems : galleryItems.filter((item) => item.type === filter);
    galleryIndex = 0;
    const track = $("#gallery-track");
    track.innerHTML = visibleGallery.map((item, index) => {
      if (item.type === "video") {
        return `<button class="gallery-item gallery-motion-${index % 3}" type="button" data-memory-index="${index}" aria-label="播放回忆片段 ${index + 1}">
          <span class="gallery-media" style="--media-bg:url('${item.poster}')">
            <video src="${item.src}#t=0.1" poster="${item.poster}" muted playsinline preload="metadata"></video>
          </span>
          <span class="video-mark" aria-hidden="true">▶</span>
        </button>`;
      }
      return `<button class="gallery-item gallery-motion-${index % 3}" type="button" data-memory-index="${index}" aria-label="查看回忆照片 ${index + 1}">
        <span class="gallery-media" style="--media-bg:url('${item.src}')">
          <img src="${item.src}" alt="我们的日常回忆" loading="lazy" decoding="async">
        </span>
      </button>`;
    }).join("");

    $("#gallery-thumbs").innerHTML = visibleGallery.map((item, index) => `
      <button type="button" data-gallery-thumb="${index}" aria-label="转到第 ${index + 1} 段回忆">
        ${item.type === "video" ? `<img src="${item.poster}" alt=""><i aria-hidden="true">▶</i>` : `<img src="${item.src}" alt="" loading="lazy">`}
      </button>`).join("");

    function classifyMedia(media) {
      const width = media.naturalWidth || media.videoWidth;
      const height = media.naturalHeight || media.videoHeight;
      if (!width || !height) return;
      const item = media.closest(".gallery-item");
      const ratio = width / height;
      item.dataset.mediaRatio = String(ratio);
      item.classList.remove("is-portrait", "is-landscape", "is-square");
      item.classList.add(ratio > 1.18 ? "is-landscape" : ratio < .84 ? "is-portrait" : "is-square");
      item.style.setProperty("--media-ratio", String(ratio));
    }
    $$('img[loading="lazy"]', track).forEach((image) => {
      const loaded = () => { image.classList.add("is-loaded"); classifyMedia(image); };
      if (image.complete) loaded(); else image.addEventListener("load", loaded, { once: true });
    });
    $$("video", track).forEach((video, index) => {
      const loaded = () => classifyMedia(video);
      if (video.readyState >= 1) loaded(); else video.addEventListener("loadedmetadata", loaded, { once: true });
      video.addEventListener("ended", () => { if (index === galleryIndex) shiftGallery(1); });
    });
    $$('[data-memory-index]', track).forEach((button) => button.addEventListener("click", () => {
      const index = Number(button.dataset.memoryIndex);
      if (index === galleryIndex) openMemory(index);
      else goToGallery(index);
    }));
    $$('[data-gallery-thumb]').forEach((button) => button.addEventListener("click", () => goToGallery(Number(button.dataset.galleryThumb))));
    setText("#gallery-total", pad(visibleGallery.length));
    updateGalleryPosition();
  }

  function shiftGallery(direction) {
    if (!visibleGallery.length) return;
    if (direction > 0 && galleryIndex === visibleGallery.length - 1) {
      restartGallery();
      return;
    }
    goToGallery((galleryIndex + direction + visibleGallery.length) % visibleGallery.length);
    haptic(6);
  }

  function restartGallery() {
    if (galleryRestarting) return;
    galleryRestarting = true;
    galleryElapsed = 0;
    const experience = $("#gallery-experience");
    experience.classList.add("is-restarting");
    clearTimeout(galleryRestartTimer);
    galleryRestartTimer = setTimeout(() => {
      goToGallery(0);
      experience.classList.remove("is-restarting");
      galleryRestarting = false;
    }, document.body.classList.contains("reduce-motion") ? 80 : 1250);
  }

  function goToGallery(index) {
    galleryIndex = clamp(index, 0, visibleGallery.length - 1);
    galleryElapsed = 0;
    galleryLastFrame = performance.now();
    updateGalleryPosition();
  }

  function updateGalleryPosition() {
    const track = $("#gallery-track");
    const items = $$(".gallery-item", track);
    const item = visibleGallery[galleryIndex];
    if (!items.length || !item) return;
    const previous = (galleryIndex - 1 + items.length) % items.length;
    const next = (galleryIndex + 1) % items.length;
    items.forEach((node, index) => {
      const mediaRatio = Number(node.dataset.mediaRatio || 1);
      const usableHeight = Math.max(360, $(".gallery-stage").clientHeight - 58);
      const fittedWidth = clamp(usableHeight * mediaRatio, innerWidth < 600 ? innerWidth - 24 : 320, Math.min(innerWidth * .82, 1120));
      node.style.setProperty("--fitted-width", `${fittedWidth}px`);
      node.classList.toggle("is-active", index === galleryIndex);
      node.classList.toggle("is-prev", index === previous && items.length > 2);
      node.classList.toggle("is-next", index === next && items.length > 2);
      node.tabIndex = index === galleryIndex ? 0 : -1;
      const video = $("video", node);
      if (!video) return;
      if (index === galleryIndex && !isGalleryPaused()) video.play().catch(() => {});
      else video.pause();
    });
    $$('[data-gallery-thumb]').forEach((node, index) => node.classList.toggle("is-active", index === galleryIndex));
    const activeThumb = $(`[data-gallery-thumb="${galleryIndex}"]`);
    const thumbStrip = $("#gallery-thumbs");
    if (activeThumb && thumbStrip) {
      const left = activeThumb.offsetLeft - thumbStrip.clientWidth / 2 + activeThumb.offsetWidth / 2;
      thumbStrip.scrollTo({ left, behavior: document.body.classList.contains("reduce-motion") ? "auto" : "smooth" });
    }
    const backdropSource = item.type === "video" ? item.poster : item.src;
    const backdrops = [$("#gallery-backdrop"), $("#gallery-backdrop-next")];
    const incomingIndex = galleryBackdropFront === 0 ? 1 : 0;
    backdrops[incomingIndex].style.backgroundImage = `url("${backdropSource}")`;
    backdrops[incomingIndex].classList.add("is-front");
    backdrops[galleryBackdropFront].classList.remove("is-front");
    galleryBackdropFront = incomingIndex;
    setText("#gallery-chapter", galleryChapter(item));
    setText("#gallery-date", galleryDate(item.src).replaceAll(".", " · "));
    $("#gallery-experience").dataset.mediaType = item.type;
    setText("#gallery-current", pad(galleryIndex + 1));
  }

  function isGalleryPaused() {
    return galleryUserPaused || galleryHoverPaused || galleryRestarting || document.hidden;
  }

  function syncGalleryPlayback() {
    const paused = isGalleryPaused();
    const button = $("#gallery-play");
    button.classList.toggle("is-paused", galleryUserPaused);
    $("i", button).textContent = galleryUserPaused ? "▶" : "Ⅱ";
    $("span", button).textContent = galleryUserPaused ? "继续播放" : "自动播放";
    button.setAttribute("aria-label", galleryUserPaused ? "继续自动播放" : "暂停自动播放");
    const video = $(".gallery-item.is-active video");
    if (video) paused ? video.pause() : video.play().catch(() => {});
    galleryLastFrame = performance.now();
  }

  function runGalleryAutoplay(now) {
    const item = visibleGallery[galleryIndex];
    const fill = $("#gallery-progress-fill");
    if (item && !isGalleryPaused()) {
      galleryElapsed += Math.min(100, now - galleryLastFrame);
      const activeVideo = $(".gallery-item.is-active video");
      if (item.type === "video" && activeVideo?.paused && !document.body.classList.contains("is-locked")) activeVideo.play().catch(() => {});
      let progress = galleryElapsed / 6500;
      if (item.type === "video" && activeVideo?.duration) progress = activeVideo.currentTime / activeVideo.duration;
      fill.style.transform = `scaleX(${clamp(progress, 0, 1)})`;
      if (item.type === "photo" && progress >= 1) shiftGallery(1);
    }
    galleryLastFrame = now;
    galleryFrame = requestAnimationFrame(runGalleryAutoplay);
  }

  function openMemory(index) {
    galleryIndex = index;
    const item = visibleGallery[index];
    const root = $("#memory-content");
    root.innerHTML = item.type === "video"
      ? `<video src="${item.src}" poster="${item.poster}" controls autoplay playsinline></video>`
      : `<img src="${item.src}" alt="放大的回忆照片">`;
    setText("#memory-index", `${pad(index + 1)} / ${pad(visibleGallery.length)}`);
    $("#memory-dialog").showModal();
  }

  function initMemoryDialog() {
    const dialog = $("#memory-dialog");
    $("#memory-close").addEventListener("click", () => dialog.close());
    $("#memory-prev").addEventListener("click", () => openMemory((galleryIndex - 1 + visibleGallery.length) % visibleGallery.length));
    $("#memory-next").addEventListener("click", () => openMemory((galleryIndex + 1) % visibleGallery.length));
    dialog.addEventListener("close", () => {
      const video = $("video", dialog);
      if (video) video.pause();
      $("#memory-content").innerHTML = "";
    });
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  }

  function renderPlace(id) {
    const place = [...content.origins, ...content.places].find((item) => item.id === id);
    if (!place) return;
    $$('[data-place], [data-city]').forEach((node) => {
      node.classList.toggle("is-active", node.dataset.place === id || node.dataset.city === id);
    });
    const photos = [place.cover, ...(place.photos || [])].filter(Boolean).slice(0, 5);
    const isOrigin = content.origins.some((item) => item.id === id);
    const detail = $("#place-detail");
    detail.classList.remove("is-entering");
    detail.innerHTML = `
      <div class="place-copy">
        <span>${isOrigin ? "LIFE ORIGIN" : "MEMORY COORDINATE"}</span>
        <h3>${place.city}</h3>
        <small>${place.date || (place.id === "nanjing" ? "2025.05.03 · FIRST JOURNEY" : "TOGETHER BY THE SEA")}</small>
        <strong>${place.caption}</strong>
        <p>${place.note}</p>
      </div>
      <div class="place-photos">
        ${photos.map((src, index) => `<figure><img src="${src}" alt="${place.city}回忆 ${index + 1}" loading="lazy" decoding="async"></figure>`).join("")}
      </div>
      <p class="place-footnote">${isOrigin ? "这是我们各自生活的原点，也是每一次奔赴开始计算距离的地方。" : "世界替我们保存了坐标，而照片替我们保存了那天的光。"}</p>`;
    requestAnimationFrame(() => detail.classList.add("is-entering"));
  }

  function initMap() {
    const canvas = $(".map-canvas");
    const points = $$('[data-city], [data-place]', canvas);
    let routeIndex = 0;
    let routeTimer = 0;
    let userHoldUntil = 0;
    const selectPoint = (button, manual = false) => {
      renderPlace(button.dataset.place || button.dataset.city);
      routeIndex = points.indexOf(button);
      if (manual) userHoldUntil = Date.now() + 11000;
    };
    points.forEach((button) => button.addEventListener("click", () => selectPoint(button, true)));
    const visibility = new IntersectionObserver((entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      clearInterval(routeTimer);
      if (!visible || document.body.classList.contains("reduce-motion")) return;
      routeTimer = setInterval(() => {
        if (Date.now() < userHoldUntil) return;
        routeIndex = (routeIndex + 1) % points.length;
        selectPoint(points[routeIndex]);
      }, 5200);
    }, { threshold: .42 });
    visibility.observe(canvas);
  }

  function renderPortraits() {
    const moments = content.cuteMoments || content.portraits;
    $("#portrait-grid").innerHTML = moments.map((item, index) => `
      <article class="portrait-card portrait-scene mood-${index + 1} reveal" style="--portrait-index:${index};--portrait-bg:url('${item.image}')">
        <div class="portrait-atmosphere" aria-hidden="true"></div>
        <div class="portrait-dust" aria-hidden="true">${Array.from({ length: 13 }, () => "<i></i>").join("")}</div>
        <div class="portrait-scene-layout">
          <figure class="portrait-frame">
            <span class="portrait-reflection" aria-hidden="true"></span>
            <img src="${item.image}" alt="${item.title}" loading="lazy" decoding="async">
          </figure>
          <div class="portrait-copy">
            <span>0${index + 1} · ${item.state || "IN MY EYES"}</span>
            <h3>${item.title}</h3>
            <i aria-hidden="true"></i>
            <p>${item.text}</p>
          </div>
        </div>
      </article>`).join("") + `<p class="portrait-vow reveal">你每一种样子，我都想好好接住。</p>`;
    $$(".portrait-scene img").forEach((image) => {
      const ready = () => {
        const scene = image.closest(".portrait-scene");
        const ratio = image.naturalWidth / image.naturalHeight;
        scene.style.setProperty("--portrait-ratio", String(ratio));
        scene.classList.add(ratio < .78 ? "is-portrait" : ratio > 1.15 ? "is-landscape" : "is-square", "is-media-ready");
      };
      if (image.complete && image.naturalWidth) ready();
      else {
        image.addEventListener("load", ready, { once: true });
        image.decode?.().then(ready).catch(() => {});
      }
    });
    $("#gratitude-lines").innerHTML = content.gratitude.map((line, index) => `
      <article class="gratitude-line reveal">
        <span>0${index + 1}</span>
        <div><small>${["命运", "信任", "认真", "以后"][index]}</small><p>${line}</p></div>
      </article>`).join("") + `
      <p class="gratitude-final reveal">你给我的，从来不只是一段爱情，<br>而是一整个愿意与我同行的自己。</p>`;
  }

  function renderLetter() {
    const signature = content.letter.at(-1).replace("爱你的 ", "");
    const lines = content.letter.slice(0, -1);
    $("#letter-body").innerHTML = lines.map((line, index) => {
      const key = [3, 6, 7].includes(index);
      return `<p class="letter-line${key ? " is-key" : ""}"${key ? ` data-type-text="${line}"` : ""}>${line}</p>`;
    }).join("") + `
      <div class="letter-signature reveal" aria-label="爱你的 ${signature}">
        <span>爱你的</span>
        <svg viewBox="0 0 420 120" role="img" aria-hidden="true">
          <text x="18" y="88">${signature}</text>
        </svg>
        <time datetime="2026-08-19">二〇二六年七夕</time>
      </div>`;

    const typeObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting || entry.target.dataset.typed === "yes") return;
        const node = entry.target;
        const full = node.dataset.typeText;
        node.dataset.typed = "yes";
        if (document.body.classList.contains("reduce-motion")) return;
        node.textContent = "";
        let index = 0;
        const timer = setInterval(() => {
          node.textContent = full.slice(0, ++index);
          if (index >= full.length) clearInterval(timer);
        }, 52);
        observer.unobserve(node);
      });
    }, { threshold: .6 });
    $$(".letter-line.is-key").forEach((node) => typeObserver.observe(node));
    const signatureNode = $(".letter-signature");
    const readObserver = new IntersectionObserver((entries, observer) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      markStoryProgress("letter");
      observer.disconnect();
    }, { threshold: .72 });
    readObserver.observe(signatureNode);
  }

  function renderFuture() {
    const stored = storage.get("futureV2", []);
    const selected = new Set(stored.filter((value) => typeof value === "string"));
    $("#future-list").innerHTML = content.futurePlans.map((plan, index) => `
      <button type="button" class="future-item${selected.has(plan) ? " is-selected" : ""}" data-future="${index}" data-plan="${plan}" aria-pressed="${selected.has(plan)}">
        <b>${pad(index + 1)}</b><span>${plan}</span><i aria-hidden="true"></i>
      </button>`).join("");
    updateFutureCount();
    $$('[data-future]').forEach((button) => button.addEventListener("click", () => {
      button.classList.toggle("is-selected");
      button.setAttribute("aria-pressed", String(button.classList.contains("is-selected")));
      const values = $$('[data-future].is-selected').map((node) => node.dataset.plan);
      storage.set("futureV2", values);
      renderFutureSky();
      updateFutureCount();
      haptic(8);
      if (values.length === 7) toast("七个约定，正好对应七夕。我们慢慢实现。");
    }));
    renderFutureSky();
  }

  function renderFutureSky() {
    const plans = content.futurePlans;
    const selected = new Set($$('[data-future].is-selected').map((node) => Number(node.dataset.future)));
    const points = plans.map((_, index) => {
      const angle = index * 2.399963;
      const radius = 34 + Math.sqrt((index + 1) / plans.length) * 142;
      return { x: 400 + Math.cos(angle) * radius * 2.05, y: 180 + Math.sin(angle) * radius };
    });
    const selectedPoints = points.filter((_, index) => selected.has(index));
    $("#future-star-lines").innerHTML = selectedPoints.length > 1
      ? `<path class="future-constellation-line" d="${selectedPoints.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ")}"></path>`
      : "";
    $("#future-star-nodes").innerHTML = points.map((point, index) => `
      <circle class="future-star${selected.has(index) ? " is-lit" : ""}" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${selected.has(index) ? 4.2 : 2.2}"></circle>`).join("");
    $("#future-sky").classList.toggle("has-stars", selected.size > 0);
  }

  function updateFutureCount() {
    setText("#future-count", $$('[data-future].is-selected').length);
  }

  function initCapsule() {
    setText("#capsule-message", content.capsule.message);
    $("#capsule-open").addEventListener("click", () => {
      const message = $("#capsule-message");
      message.classList.toggle("is-open");
      message.setAttribute("aria-hidden", String(!message.classList.contains("is-open")));
      haptic([10, 30, 10]);
    });
  }

  function initPet() {
    const giftWrap = $("#gift-wrap");
    const petHome = $("#pet-home");
    const puppy = $("#puppy");
    const legacyState = storage.get("pet", {});
    const petState = { bond: 28, energy: 72, opened: false, feeds: 0, rewards: 0, ...legacyState, ...storage.get("petV2", {}) };
    const actions = $$('[data-pet-action]');
    const rewardNote = $("#pet-reward-note");
    const rewardLines = [
      "小七的纸条：晓玲，你一出现，今天就有了好天气。",
      "小七的纸条：致行说，见到你时，他的心会先跑过去。",
      "小七的纸条：你被认真爱着，这件事不许忘记。",
      "小七的纸条：下次见面，要替我多抱你一会儿。",
      "小七的纸条：你所有的小情绪，在这里都有位置。",
    ];
    let messageTimer;
    let actionTimer;
    let rewardTimer;
    let busy = false;
    const keepsakeThresholds = [50, 75, 100];
    let knownKeepsakes = keepsakeThresholds.filter((threshold) => petState.bond >= threshold).length;

    function updateStats() {
      petState.bond = clamp(petState.bond, 0, 100);
      petState.energy = clamp(petState.energy, 0, 100);
      $("#bond-bar").style.width = `${petState.bond}%`;
      $("#energy-bar").style.width = `${petState.energy}%`;
      setText("#pet-reward-count", petState.rewards || 0);
      const keepsakes = keepsakeThresholds.filter((threshold) => petState.bond >= threshold).length;
      petState.keepsakes = keepsakes;
      setText("#pet-keepsake-count", keepsakes);
      $$('[data-keepsake]').forEach((node, index) => node.classList.toggle("is-collected", index < keepsakes));
      if (keepsakes > knownKeepsakes) {
        knownKeepsakes = keepsakes;
        toast(`小七叼来第 ${keepsakes} 朵心意花，已经放进收藏。`, 3600);
      }
      storage.set("petV2", petState);
    }

    function say(message) {
      clearTimeout(messageTimer);
      setText("#pet-message", message);
      messageTimer = setTimeout(() => setText("#pet-message", "我会替致行陪着你。"), 3200);
    }

    function setBusy(next) {
      busy = next;
      petHome.setAttribute("aria-busy", String(next));
      actions.forEach((button) => { button.disabled = next; });
    }

    function clearAction() {
      petHome.classList.remove("action-petting", "action-feeding", "action-chasing", "action-settling", "action-waking");
      puppy.classList.remove("is-happy", "is-enjoying", "is-eating", "is-running");
    }

    function finishAction(delay, callback) {
      clearTimeout(actionTimer);
      actionTimer = setTimeout(() => {
        clearAction();
        setBusy(false);
        callback?.();
      }, document.body.classList.contains("reduce-motion") ? Math.min(delay, 350) : delay);
    }

    function showReward() {
      const line = rewardLines[(petState.rewards - 1) % rewardLines.length];
      rewardNote.textContent = line;
      rewardNote.classList.add("is-visible");
      clearTimeout(rewardTimer);
      rewardTimer = setTimeout(() => rewardNote.classList.remove("is-visible"), 4800);
      toast(`小七送来第 ${petState.rewards} 张心意纸条`, 3200);
    }

    function openGift(quiet = false) {
      giftWrap.classList.add("is-open");
      petHome.setAttribute("aria-hidden", "false");
      petState.opened = true;
      updateStats();
      if (!quiet) {
        haptic([15, 50, 25]);
        setTimeout(() => toast("七夕礼物已领取：电子小狗「小七」"), 650);
      }
    }

    if (petState.opened) openGift(true);
    $("#gift-box").addEventListener("click", () => openGift());

    function performAction(action) {
      if (busy) return;
      markStoryProgress("pet");
      clearAction();
      void petHome.offsetWidth;
      if (action === "pet") {
        setBusy(true);
        petState.bond = clamp(petState.bond + 7, 0, 100);
        petHome.classList.add("action-petting");
        puppy.classList.add("is-enjoying");
        say("嗯……小七最喜欢晓玲摸摸头。");
        finishAction(2500);
      }
      if (action === "feed") {
        setBusy(true);
        petState.energy = clamp(petState.energy + 12, 0, 100);
        petState.bond = clamp(petState.bond + 3, 0, 100);
        petState.feeds = (petState.feeds || 0) + 1;
        const receivesReward = petState.feeds % 3 === 0;
        if (receivesReward) petState.rewards = (petState.rewards || 0) + 1;
        petHome.classList.add("action-feeding");
        puppy.classList.add("is-eating");
        say(receivesReward ? "吃饱啦！小七还藏了一张纸条给你。" : `好香！再投喂 ${3 - petState.feeds % 3} 次会有小惊喜。`);
        finishAction(2850, () => {
          puppy.classList.add("is-happy");
          if (receivesReward) showReward();
        });
      }
      if (action === "play") {
        if (petState.energy < 10) {
          say("小七有一点困，先让我休息一下吧。");
        } else {
          setBusy(true);
          petState.energy = clamp(petState.energy - 9, 0, 100);
          petState.bond = clamp(petState.bond + 5, 0, 100);
          const chaseDistance = Math.min(330, petHome.clientWidth * .56);
          petHome.style.setProperty("--chase-distance", `${chaseDistance}px`);
          petHome.style.setProperty("--chase-dog", `${-Math.min(220, chaseDistance * .68)}px`);
          petHome.classList.add("action-chasing");
          puppy.classList.add("is-running");
          say("球飞出去啦，小七马上把它带回来！");
          finishAction(3600, () => {
            puppy.classList.add("is-happy");
            say("接到啦！再陪小七玩一次吧。");
          });
        }
      }
      if (action === "sleep") {
        if (petHome.classList.contains("state-sleeping")) {
          say("嘘……小七正梦见你和致行一起回家。");
          return;
        }
        setBusy(true);
        petState.energy = clamp(petState.energy + 18, 0, 100);
        petHome.classList.add("action-settling");
        say("晚安晓玲，小七会安静陪你做个好梦。");
        finishAction(1250, () => {
          petHome.classList.add("state-sleeping");
          puppy.classList.add("is-sleeping");
        });
      }
      updateStats();
      haptic(8);
      if (petState.bond >= 100) toast("小七与你的亲密度已经满了。它会一直记得你。");
    }

    actions.forEach((button) => button.addEventListener("click", () => {
      const action = button.dataset.petAction;
      if (!petHome.classList.contains("state-sleeping") || action === "sleep") {
        performAction(action);
        return;
      }
      if (busy) return;
      setBusy(true);
      petHome.classList.remove("state-sleeping");
      puppy.classList.remove("is-sleeping");
      petHome.classList.add("action-waking");
      say("小七醒来啦，伸个懒腰就陪你。");
      finishAction(850, () => performAction(action));
    }));

    petHome.addEventListener("pointermove", (event) => {
      if (matchMedia("(pointer: coarse)").matches || busy || petHome.classList.contains("state-sleeping")) return;
      const rect = puppy.getBoundingClientRect();
      const x = clamp((event.clientX - (rect.left + rect.width / 2)) / 140, -1, 1);
      const y = clamp((event.clientY - (rect.top + rect.height / 2)) / 120, -1, 1);
      $$(".eye", puppy).forEach((eye) => { eye.style.transform = `translate(${x * 2}px,${y * 2}px)`; });
    });
  }

  function initMusic() {
    const player = $("#music-player");
    const audio = $("#audio");
    const playButton = $("#track-play");
    const volumeInput = $("#track-volume");
    const muteButton = $("#track-mute");
    let trackIndex = storage.get("track", 0) % content.music.length;
    let desiredVolume = clamp(Number(storage.get("volume", 0.55)), 0, 1);
    let muted = storage.get("muted", false);
    let fadeFrame = 0;
    let failedTracks = 0;

    function formatTime(seconds) {
      if (!Number.isFinite(seconds)) return "0:00";
      return `${Math.floor(seconds / 60)}:${pad(Math.floor(seconds % 60))}`;
    }

    function fadeTo(target, duration = 550) {
      cancelAnimationFrame(fadeFrame);
      const from = audio.volume;
      const started = performance.now();
      return new Promise((resolve) => {
        const step = (now) => {
          const progress = clamp((now - started) / duration, 0, 1);
          audio.volume = from + (target - from) * (1 - Math.pow(1 - progress, 3));
          if (progress < 1) fadeFrame = requestAnimationFrame(step);
          else resolve();
        };
        fadeFrame = requestAnimationFrame(step);
      });
    }

    async function loadTrack(autoplay = false, transition = false) {
      if (transition && !audio.paused) await fadeTo(0, 320);
      const track = content.music[trackIndex];
      audio.src = track.src;
      audio.load();
      setText("#track-title", track.title);
      setText("#track-artist", track.artist);
      setText("#track-time", "0:00");
      setText("#track-duration", "0:00");
      $("#track-seek").value = 0;
      storage.set("track", trackIndex);
      if (autoplay) {
        audio.volume = 0;
        try {
          await audio.play();
          failedTracks = 0;
          await fadeTo(muted ? 0 : desiredVolume, 780);
        } catch {
          toast("轻触播放键，让音乐继续。");
        }
      }
    }

    function setPlaying(playing) {
      player.classList.toggle("is-playing", playing);
      playButton.textContent = playing ? "Ⅱ" : "▶";
      playButton.setAttribute("aria-label", playing ? "暂停" : "播放");
      playButton.title = playing ? "暂停" : "播放";
    }

    $("#music-open").addEventListener("click", () => {
      const open = !player.classList.contains("is-open");
      player.classList.toggle("is-open", open);
      player.setAttribute("aria-hidden", String(!open));
    });
    $("#music-close").addEventListener("click", () => {
      player.classList.remove("is-open");
      player.setAttribute("aria-hidden", "true");
    });
    playButton.addEventListener("click", async () => {
      if (audio.paused) {
        audio.volume = 0;
        try { await audio.play(); await fadeTo(muted ? 0 : desiredVolume, 600); } catch { toast("浏览器暂时没有允许播放，请再轻触一次。"); }
      } else {
        await fadeTo(0, 300);
        audio.pause();
      }
    });
    $("#track-prev").addEventListener("click", () => { trackIndex = (trackIndex - 1 + content.music.length) % content.music.length; loadTrack(true, true); });
    $("#track-next").addEventListener("click", () => { trackIndex = (trackIndex + 1) % content.music.length; loadTrack(true, true); });
    audio.addEventListener("play", () => setPlaying(true));
    audio.addEventListener("pause", () => setPlaying(false));
    audio.addEventListener("ended", () => { trackIndex = (trackIndex + 1) % content.music.length; loadTrack(true, true); });
    audio.addEventListener("loadedmetadata", () => setText("#track-duration", formatTime(audio.duration)));
    audio.addEventListener("timeupdate", () => {
      setText("#track-time", formatTime(audio.currentTime));
      $("#track-seek").value = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
    });
    audio.addEventListener("error", () => {
      failedTracks += 1;
      if (failedTracks >= content.music.length) {
        toast("暂时无法读取音乐素材，请检查文件是否完整。");
        return;
      }
      trackIndex = (trackIndex + 1) % content.music.length;
      loadTrack(audio.dataset.started === "yes", false);
    });
    audio.addEventListener("playing", () => { audio.dataset.started = "yes"; });
    $("#track-seek").addEventListener("input", (event) => { if (audio.duration) audio.currentTime = audio.duration * Number(event.target.value) / 100; });
    function updateVolumeUI() {
      volumeInput.value = desiredVolume;
      setText("#track-volume-value", `${Math.round(desiredVolume * 100)}%`);
      muteButton.classList.toggle("is-muted", muted);
      $("span", muteButton).textContent = muted || desiredVolume === 0 ? "×" : "♪";
      muteButton.setAttribute("aria-label", muted ? "恢复声音" : "静音");
      muteButton.title = muted ? "恢复声音" : "静音";
    }
    volumeInput.addEventListener("input", (event) => {
      desiredVolume = Number(event.target.value);
      if (desiredVolume > 0) muted = false;
      if (!muted) audio.volume = desiredVolume;
      storage.set("volume", desiredVolume);
      storage.set("muted", muted);
      updateVolumeUI();
    });
    muteButton.addEventListener("click", () => {
      muted = !muted;
      storage.set("muted", muted);
      fadeTo(muted ? 0 : desiredVolume, 320);
      updateVolumeUI();
    });
    document.addEventListener("qixi:finale", (event) => {
      if (audio.paused) return;
      fadeTo(muted ? 0 : desiredVolume * (event.detail?.active ? .28 : 1), event.detail?.active ? 1400 : 900);
    });
    window.qixiMusicStart = async () => {
      audio.volume = 0;
      try {
        await audio.play();
        audio.dataset.started = "yes";
        await fadeTo(muted ? 0 : desiredVolume, 2200);
        return true;
      } catch {
        player.classList.add("is-open");
        player.setAttribute("aria-hidden", "false");
        return false;
      }
    };
    audio.volume = muted ? 0 : desiredVolume;
    updateVolumeUI();
    loadTrack(false);
  }

  function initReveal() {
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.classList.add("is-visible");
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -7%" });
    $$(".reveal, .letter-line, .map-canvas").forEach((node) => revealObserver.observe(node));

    const navLinks = $$(".chapter-nav a");
    const sectionObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        navLinks.forEach((link) => link.classList.toggle("is-active", link.getAttribute("href") === `#${entry.target.id}`));
      });
    }, { rootMargin: "-38% 0px -55%" });
    navLinks.forEach((link) => {
      const target = $(link.getAttribute("href"));
      if (target) sectionObserver.observe(target);
    });
  }

  function initScrollEffects() {
    const header = $(".site-header");
    let ticking = false;
    function update() {
      const scrollable = document.documentElement.scrollHeight - innerHeight;
      $("#progress").style.transform = `scaleX(${scrollable > 0 ? scrollY / scrollable : 0})`;
      header.classList.toggle("is-scrolled", scrollY > 40);
      if (!document.body.classList.contains("reduce-motion")) {
        $(".hero-media").style.transform = `translate3d(0,${Math.min(scrollY * 0.16, 120)}px,0)`;
      }
      const timeline = $(".timeline-list");
      if (timeline) {
        const rect = timeline.getBoundingClientRect();
        const timelineProgress = clamp((innerHeight * .62 - rect.top) / Math.max(1, rect.height), 0, 1);
        timeline.style.setProperty("--timeline-progress", timelineProgress);
      }
      ticking = false;
    }
    addEventListener("scroll", () => {
      if (!ticking) { requestAnimationFrame(update); ticking = true; }
    }, { passive: true });
    update();
  }

  function initMotionToggle() {
    const button = $("#motion-toggle");
    const reduced = storage.get("reduceMotion", false);
    document.body.classList.toggle("reduce-motion", reduced);
    button.setAttribute("aria-pressed", String(reduced));
    button.addEventListener("click", () => {
      const next = !document.body.classList.contains("reduce-motion");
      document.body.classList.toggle("reduce-motion", next);
      button.setAttribute("aria-pressed", String(next));
      button.title = next ? "恢复动画" : "减少动画";
      button.setAttribute("aria-label", button.title);
      storage.set("reduceMotion", next);
      toast(next ? "动画已调至舒缓模式" : "动画已恢复");
    });
  }

  function createAmbientStars() {
    const canvas = $("#ambient-stars");
    const ctx = canvas.getContext("2d");
    let stars = [];
    let raf;
    let pointer = { x: 0, y: 0 };

    function resize() {
      const ratio = Math.min(devicePixelRatio || 1, 1.7);
      canvas.width = innerWidth * ratio;
      canvas.height = innerHeight * ratio;
      canvas.style.width = `${innerWidth}px`;
      canvas.style.height = `${innerHeight}px`;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.min(130, Math.floor(innerWidth * innerHeight / 11000));
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * innerWidth,
        y: Math.random() * innerHeight,
        r: Math.random() * 1.15 + 0.2,
        a: Math.random() * 0.55 + 0.15,
        speed: Math.random() * 0.06 + 0.01,
      }));
    }

    function draw() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const star of stars) {
        star.y -= star.speed;
        if (star.y < -2) star.y = innerHeight + 2;
        const dx = (pointer.x - innerWidth / 2) * star.r * 0.002;
        const dy = (pointer.y - innerHeight / 2) * star.r * 0.002;
        ctx.beginPath();
        ctx.fillStyle = `rgba(229,201,138,${star.a})`;
        ctx.arc(star.x + dx, star.y + dy, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    }

    addEventListener("pointermove", (event) => { pointer = { x: event.clientX, y: event.clientY }; }, { passive: true });
    addEventListener("resize", resize, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelAnimationFrame(raf); else draw();
    });
    resize();
    draw();
  }

  function initConstellation() {
    const section = $("#constellation");
    const writing = $("#constellation-writing");
    const brush = $("#constellation-brush");
    const characters = $$(".name-character", writing);
    const stepsPerCharacter = 8;
    const total = characters.length * stepsPerCharacter;
    const lineLength = 1900;
    let written = storage.get("constellationCompleteV11", false) ? total : 0;
    let complete = written >= total;

    function scheduleHeartbeat(delay = 2.55) {
      if (document.body.classList.contains("reduce-motion")) return;
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      try {
        const audioContext = new AudioContextClass();
        audioContext.resume().catch(() => {});
        [delay, delay + .31].forEach((offset, index) => {
          const oscillator = audioContext.createOscillator();
          const gain = audioContext.createGain();
          oscillator.type = "sine";
          oscillator.frequency.setValueAtTime(index ? 52 : 58, audioContext.currentTime + offset);
          oscillator.frequency.exponentialRampToValueAtTime(38, audioContext.currentTime + offset + .18);
          gain.gain.setValueAtTime(.0001, audioContext.currentTime + offset);
          gain.gain.exponentialRampToValueAtTime(index ? .022 : .032, audioContext.currentTime + offset + .025);
          gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + offset + .2);
          oscillator.connect(gain).connect(audioContext.destination);
          oscillator.start(audioContext.currentTime + offset);
          oscillator.stop(audioContext.currentTime + offset + .22);
        });
        setTimeout(() => audioContext.close().catch(() => {}), (delay + 1) * 1000);
      } catch { /* Heartbeat enhancement is optional when audio is unavailable. */ }
    }

    function updateWriting() {
      characters.forEach((character, index) => {
        const progress = clamp((written - index * stepsPerCharacter) / stepsPerCharacter, 0, 1);
        character.classList.toggle("is-active", progress > 0 && progress < 1);
        character.classList.toggle("is-written", progress >= 1);
        $$(".name-line, .name-line-aura", character).forEach((line) => {
          line.style.strokeDasharray = String(lineLength);
          line.style.strokeDashoffset = String(lineLength * (1 - progress));
        });
      });
      const characterIndex = Math.min(characters.length - 1, Math.floor(written / stepsPerCharacter));
      const local = written >= total ? 1 : (written % stepsPerCharacter) / stepsPerCharacter;
      const centers = [330, 600, 870];
      const brushX = centers[characterIndex] - 116 + local * 232;
      const brushY = 341 - Math.sin(local * Math.PI) * 72 + Math.sin(local * Math.PI * 4) * 22;
      brush.setAttribute("cx", String(brushX));
      brush.setAttribute("cy", String(brushY));
      brush.classList.toggle("is-hidden", complete || written === 0);
      setText("#star-status b", Math.round(written / total * 100));
    }

    function completeWriting() {
      complete = true;
      storage.set("constellationCompleteV11", true);
      markStoryProgress("constellation");
      section.classList.add("is-complete");
      updateWriting();
      const closeDelay = document.body.classList.contains("reduce-motion") ? 0 : 2350;
      setTimeout(() => {
        section.classList.add("is-heart-closed");
      }, closeDelay);
      scheduleHeartbeat(2.15);
      haptic([45, 110, 60]);
    }

    function addStroke() {
      if (complete) return;
      written += 1;
      updateWriting();
      haptic(7);
      if (written % stepsPerCharacter === 0 && written < total) {
        section.classList.add("is-character-flash");
        setTimeout(() => section.classList.remove("is-character-flash"), 650);
      }
      if (written >= total) completeWriting();
    }

    if (complete) {
      section.classList.add("is-complete");
      section.classList.add("is-heart-closed");
      markStoryProgress("constellation");
    }
    updateWriting();
    $("#add-star").addEventListener("click", addStroke);
    section.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button") || complete) return;
      addStroke();
    });
  }

  function initKeepsake() {
    const dialog = $("#card-dialog");
    const canvas = $("#keepsake-canvas");
    const ctx = canvas.getContext("2d");

    async function createCard() {
      const image = new Image();
      image.src = content.hero.image;
      await image.decode();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const imageRatio = image.width / image.height;
      const targetRatio = canvas.width / canvas.height;
      let sx = 0, sy = 0, sw = image.width, sh = image.height;
      if (imageRatio > targetRatio) { sw = image.height * targetRatio; sx = (image.width - sw) / 2; }
      else { sh = image.width / targetRatio; sy = (image.height - sh) / 2; }
      ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const shade = ctx.createLinearGradient(0, 0, 0, canvas.height);
      shade.addColorStop(0, "rgba(8,8,11,.15)");
      shade.addColorStop(.5, "rgba(8,8,11,.3)");
      shade.addColorStop(1, "rgba(8,8,11,.92)");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "rgba(229,201,138,.72)";
      ctx.lineWidth = 2;
      ctx.strokeRect(44, 44, canvas.width - 88, canvas.height - 88);
      ctx.textAlign = "center";
      ctx.fillStyle = "#e5c98a";
      ctx.font = "24px Georgia";
      ctx.fillText("OUR FIRST QIXI · 2026", 540, 130);
      ctx.fillStyle = "#fffdfa";
      ctx.font = '84px "Microsoft YaHei"';
      ctx.fillText("陈致行  ×  宋晓玲", 540, 1060);
      ctx.fillStyle = "rgba(255,253,250,.76)";
      ctx.font = '32px "Microsoft YaHei"';
      ctx.fillText(`相爱 ${localDayDifference(content.dates.together)} 天`, 540, 1130);
      ctx.fillStyle = "#e5c98a";
      ctx.font = '30px "Microsoft YaHei"';
      ctx.fillText("愿每一次看向未来，都能在里面看见彼此。", 540, 1232);
      ctx.fillStyle = "rgba(255,253,250,.55)";
      ctx.font = "22px Georgia";
      ctx.fillText("2026.08.19", 540, 1300);
      $("#card-download").href = canvas.toDataURL("image/png");
      dialog.showModal();
    }

    $("#card-create").addEventListener("click", () => createCard().catch(() => toast("纪念卡生成失败，请通过本地服务打开页面。")));
    $("#card-close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  }

  function initFinale() {
    const finale = $("#finale");
    let active = false;
    const observer = new IntersectionObserver((entries) => {
      const next = entries.some((entry) => entry.isIntersecting);
      if (next === active) return;
      active = next;
      finale.classList.toggle("is-playing", active);
      document.dispatchEvent(new CustomEvent("qixi:finale", { detail: { active } }));
    }, { threshold: .5 });
    observer.observe(finale);
  }

  function initEasterEggs() {
    const secret = $("#secret-star");
    const dialog = $("#easter-dialog");
    const refreshSecret = () => {
      const progress = { constellation: false, letter: false, pet: false, ...storage.get("storyProgressV2", {}) };
      const unlocked = progress.constellation && progress.letter && progress.pet;
      secret.classList.toggle("is-unlocked", unlocked);
      secret.disabled = !unlocked;
      secret.setAttribute("aria-hidden", String(!unlocked));
      secret.setAttribute("aria-label", unlocked ? "打开只给晓玲的隐藏星光" : "一颗尚未点亮的星");
    };
    document.addEventListener("qixi:story-progress", refreshSecret);
    refreshSecret();
    secret.addEventListener("click", () => {
      if (secret.disabled) return;
      dialog.showModal();
      storage.set("easterSeen", true);
      haptic([18, 45, 18]);
    });
    $("#easter-close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });

    let markClicks = 0;
    let markTimer;
    $(".header-mark").addEventListener("click", (event) => {
      markClicks += 1;
      clearTimeout(markTimer);
      markTimer = setTimeout(() => { markClicks = 0; }, 1500);
      if (markClicks < 5) return;
      event.preventDefault();
      toast("隐藏坐标 1115：在所有平行时空里，我也想走向你。", 4200);
      markClicks = 0;
    });

    let pressTimer;
    const heroName = $("#hero-name");
    const begin = () => { pressTimer = setTimeout(() => toast("宋晓玲，是我写进未来的名字。", 3600), 1200); };
    const cancel = () => clearTimeout(pressTimer);
    heroName.addEventListener("pointerdown", begin);
    heroName.addEventListener("pointerup", cancel);
    heroName.addEventListener("pointerleave", cancel);
  }

  function initGlobalInteractions() {
    let scrollAnimation = 0;
    $$('.site-header a[href^="#"], .scroll-cue').forEach((link) => link.addEventListener("click", (event) => {
      const target = $(link.getAttribute("href"));
      if (!target) return;
      event.preventDefault();
      cancelAnimationFrame(scrollAnimation);
      const start = scrollY;
      const end = target.getBoundingClientRect().top + scrollY;
      const distance = end - start;
      if (document.body.classList.contains("reduce-motion")) {
        scrollTo(0, end);
        return;
      }
      const started = performance.now();
      const duration = 900;
      const step = (now) => {
        const progress = clamp((now - started) / duration, 0, 1);
        const eased = 1 - Math.pow(1 - progress, 4);
        scrollTo(0, start + distance * eased);
        if (progress < 1) scrollAnimation = requestAnimationFrame(step);
      };
      scrollAnimation = requestAnimationFrame(step);
    }));
    addEventListener("resize", () => requestAnimationFrame(updateGalleryPosition), { passive: true });
    document.addEventListener("click", (event) => {
      if (event.target.closest("button, a, input")) haptic(5);
    });
  }

  initContent();
  initGate();
  initMemoryDialog();
  initMap();
  initPet();
  initMusic();
  initReveal();
  initScrollEffects();
  initMotionToggle();
  createAmbientStars();
  initAnniversaryEffects();
  initConstellation();
  initKeepsake();
  initFinale();
  initEasterEggs();
  initGlobalInteractions();
})();
