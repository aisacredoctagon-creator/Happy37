import { gsap } from 'gsap';
import { CONFIG } from './config.js';
import { SCENES_2D } from './scenes2d.js';
import { h, mediaExists } from './assets.js';
import { mountScene0 } from './scene0.js';
import { createDebugPanel } from './debug.js';
import { audio } from './audio.js';
import { createAudioIndicator } from './audio-indicator.js';
import { closeActiveTVPlayer } from './tv-player.js';

const TITLES = {
  0: 'Pembuka', 1: 'Tiket', 2: 'Di Kereta', 3: 'Surabaya', 4: 'Toko Antik',
  5: 'Gembok Koper', 6: 'Isi Koper', 7: 'Bagian Kereta', 8: 'Catatan',
  9: 'Kereta Jadi', 10: 'Tutup Koper', 11: 'Bola Tenis', 12: 'Kejutan',
};
const TOTAL = 12;

const $ = (id) => document.getElementById(id);
const el = {
  gl: $('gl'), stage: $('stage2d'),
  action: $('actionBtn'), hint: $('hint'), counter: $('counter'),
  note: $('note'), noteTitle: $('noteTitle'), noteTagline: $('noteTagline'), noteBody: $('noteBody'), noteClose: $('noteClose'),
  flash: $('flash'), fader: $('fader'), confetti: $('confetti'),
  endBar: $('endBar'), endWatch: $('endWatch'), endRestart: $('endRestart'), endStart: $('endStart'),
  start: $('start'), startBtn: $('startBtn'), startTitle: $('startTitle'),
  mute: $('muteBtn'), error: $('error'),
};

/* ---------------- Scene 0 (halaman pembuka) ---------------- */
el.startTitle.textContent = `Sebuah perjalanan kecil untuk ${CONFIG.recipient}`;
// onStart = tap pertama sudah membuka audio dan intro mulai (main.js hanya memasang cadangan pemuatan dunia 3D)
const scene0 = mountScene0(el.start, el.startBtn, { onStart: () => { clearTimeout(preloadTimer); preloadTimer = setTimeout(preloadWorld, 40000); } });

let stage = 0;      // scene yang sedang ditampilkan (0 = pembuka, 1–12), ikut berubah saat alur 3D maju sendiri
let debugPanel = null;

function setStage(n) {
  stage = n;
  if (n >= 11) { hideRestart(); fromGreeting = false; }   // (enterStage(10) memanggil setStage(9) dulu, jadi hanya n ≥ 11) scene 11/12 dicapai tanpa goTo (alur 3D mulus): "Mulai dari awal" hanya untuk scene 10
  debugPanel?.update(n);
  audio.setScene(n);          // musik & ambience scene ini (crossfade), SFX pembuka, preload scene berikutnya
}

// Subtitle/caption dihapus — dibiarkan no-op supaya pemanggil di scene tidak error.
function caption() {}

let actionHandler = null;
function showAction(label, fn, opts = {}) {
  actionHandler = fn;
  el.action.classList.toggle('is-corner', !!opts.corner); // opts.corner: pojok kanan bawah, tengah layar dikosongkan
  if (opts.corner) {
    // tombol pojok (mis. "Turun"): label + panah kanan yang beranimasi
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrow.setAttribute('class', 'btn-arrow');
    arrow.setAttribute('viewBox', '0 0 24 24');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.innerHTML = '<path d="M4 12h15M12.5 5.5 19 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
    const text = document.createElement('span');
    text.textContent = label;
    el.action.replaceChildren(text, arrow);
  } else {
    el.action.textContent = label;
  }
  el.action.hidden = false;
  gsap.fromTo(el.action, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)', clearProps: 'all' }); // clearProps: sisa style inline GSAP tidak menimpa hover CSS
}
function hideAction() { el.action.hidden = true; actionHandler = null; }
el.action.addEventListener('click', () => { const fn = actionHandler; audio.sfx('btn_press');   // dipakai tombol "Turun" (scene 2) dan "Tutup Koper" (scene 10)
  hideAction(); fn?.(); });

const pill = (node) => (text) => {
  node.hidden = !text;
  if (text) node.textContent = text;
};
const hint = pill(el.hint);
const counter = pill(el.counter);

function flash(strength = 1) {
  gsap.timeline()
    .to(el.flash, { opacity: 0.75 * strength, duration: 0.25, ease: 'power1.in' })
    .to(el.flash, { opacity: 0, duration: 0.6, ease: 'power1.out' });
}

let skipFade = false; // debug: transisi instan
function fade(to, color = 'black', duration = 0.45) {
  el.fader.style.background = color === 'white' ? '#fff8ec' : '#0d0806';
  if (skipFade) duration = 0;
  return new Promise((r) => gsap.to(el.fader, { opacity: to, duration, ease: 'power1.inOut', onComplete: r }));
}

let cancelNote = null;
// engraved: tulisan sudah terukir di model 3D (ultra zoom-in) → kertas catatan HTML disembunyikan, hanya tombol ✕ yang tampil
function openNote(part, { engraved = false } = {}) {
  el.note.classList.toggle('is-engraved', engraved);
  el.noteTitle.textContent = part.division;
  el.noteTagline.hidden = !part.tagline;
  el.noteTagline.textContent = part.tagline || '';
  el.noteBody.replaceChildren(
    ...part.messages.map((m) => h('div', { class: 'note-msg' }, h('p', { class: 'note-author' }, m.author), h('p', {}, m.text))),
    ...(part.closing ? [h('div', { class: 'note-msg' }, h('p', {}, part.closing))] : []),
  );
  el.note.hidden = false;
  if (!engraved) audio.sfx('open_paper');   // surat di scene 10; scene 8 (tulisan terukir) tanpa suara buka/tutup
  gsap.fromTo(el.note.querySelector('.note-paper'), { y: 30, opacity: 0, scale: 0.96 }, { y: 0, opacity: 1, scale: 1, duration: 0.45, ease: 'power2.out' });
  gsap.fromTo(el.note, { opacity: 0 }, { opacity: 1, duration: 0.3 });
  el.noteClose.focus({ preventScroll: true });
  return new Promise((resolve) => {
    const close = () => {
      cancelNote = null;
      if (!engraved) audio.sfx('close_paper');
      el.noteClose.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
      gsap.to(el.note, { opacity: 0, duration: 0.25, onComplete: () => { el.note.hidden = true; resolve(); } });
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    el.noteClose.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    // dipanggil saat scene dibongkar (loncat scene): tutup tanpa me-resolve, supaya alur 3D lama tidak lanjut
    cancelNote = () => {
      el.noteClose.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
      gsap.killTweensOf(el.note);
      el.note.hidden = true;
      cancelNote = null;
    };
  });
}

// Pop-up tombol akhir (scene 12 versi 3D): hanya muncul setelah video selesai / ditutup. "Ulangi video" memanggil onWatch() (zoom in + putar dari awal, lihat shop3d.js & tv-player.js); "Lihat ucapan" → scene 10
let endWatchHandler = null;
function showEnd(onWatch, label = 'Lihat Kereta Lagi') {
  endWatchHandler = onWatch;
  el.endWatch.hidden = !onWatch;
  el.endRestart.hidden = !onWatch;   // "Ulangi video" butuh handler pemutaran
  $('endWatchLabel').textContent = label;
  el.endBar.hidden = false;
  gsap.killTweensOf(el.endBar);
  gsap.fromTo(el.endBar, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6 });
}
function hideEnd() {
  endWatchHandler = null;
  gsap.killTweensOf(el.endBar);
  el.endBar.hidden = true;
}
// "Lihat ucapan": kembali ke scene 10 lewat goTo (alur normal sesudahnya: 10 → 11 → 12). Pembersihan scene 12 ada di goTo (leaveShop + confetti).
el.endWatch.addEventListener('click', () => { if (!endWatchHandler) return; audio.sfx('btn_press'); hideEnd(); fromGreeting = true; goTo(10); });
// "Ulangi video": putar video yang baru ditonton dari awal (BUKAN mengulang scene): pop-up & confetti disembunyikan, audio lain dimatikan oleh player (silenceGame) seperti pemutaran pertama.
// Pop-up + confetti (tepat 1×) muncul lagi lewat afterWatching() di shop3d.js saat video selesai.
el.endRestart.addEventListener('click', () => { const play = endWatchHandler; if (!play) return; audio.sfx('ui_click'); hideEnd(); clearConfetti(); play(); });

// Penanda "scene 10 dibuka lewat Lihat ucapan dari scene 12": hanya itu yang memunculkan tombol "Mulai dari awal" di scene 10 (putaran kedua).
// Dihapus begitu keluar dari scene 10; "Mulai dari awal" memuat ulang halaman (sama seperti debug jump ke scene 0) → semua state, timer, listener & audio benar-benar baru.
let fromGreeting = false;
const restartBtn = $('restartBtn');
function hideRestart() { restartBtn.hidden = true; }
let restarting = false;
async function restartFromStart() {
  if (restarting) return;
  restarting = true;
  restartBtn.disabled = true;
  el.endStart.disabled = true;
  audio.sfx('ui_click');
  fromGreeting = false;
  await fade(1, 'black', 0.4);
  const url = new URL(location.href);
  url.searchParams.delete('scene');
  location.href = url;
}
restartBtn.addEventListener('click', restartFromStart);
el.endStart.addEventListener('click', restartFromStart);   // tombol oranye di pop-up akhir (scene 12)

/** Hapus confetti yang masih jatuh / tertunda (tween GSAP + elemen) — dipakai saat scene dibongkar. */
function clearConfetti() {
  gsap.killTweensOf(el.confetti.children);
  el.confetti.replaceChildren();
}
function confetti() {
  audio.sfx('confetti');
  const colors = ['#e4572e', '#f2b134', '#b4d44e', '#3fa7d6', '#f6efe2', '#d16ba5'];
  const W = window.innerWidth, H = window.innerHeight;
  for (let i = 0; i < 140; i++) {
    const c = h('i', { style: `background:${colors[i % colors.length]};left:${Math.random() * W}px;` });
    el.confetti.append(c);
    gsap.fromTo(c,
      { y: -20 - Math.random() * H * 0.4, rotate: Math.random() * 360, opacity: 1 },
      {
        y: H + 40, x: `+=${(Math.random() - 0.5) * 220}`, rotate: `+=${360 + Math.random() * 540}`,
        duration: 2.8 + Math.random() * 2.2, ease: 'power1.in', delay: Math.random() * 0.8,
        onComplete: () => c.remove(),
      });
  }
}

/* ---------------- 3D world (lazy) ---------------- */
let worldPromise = null;
function getWorld() {
  worldPromise ??= import('./world3d.js').then(({ createWorld }) => createWorld({
    canvas: el.gl,
    ui: { setStage, caption, hint, counter, showAction, hideAction, flash, openNote, showEnd, hideEnd, confetti },
    // koper sudah tertutup: kalau toko 3D tersedia, scene 11 berlanjut di ruang yang sama TANPA fade hitam
    // (kamera mundur dari koper, Gasing datang membawa tas tenis); kalau tidak → scene 11 versi 2D dengan fade
    onDone: (inRoom) => {
      if (!inRoom) return goTo(11, { fade: 'black' });
      current = 11;
      setStage(11);
      caption(CONFIG.captions.t11);
    },
    // koper diketuk di toko → langsung scene 5 TANPA fade (satu ruang 3D yang sama; kamera terbang ke gembok)
    onShopOpen: () => { current = 5; setStage(5); },
    // Gasing sudah masuk ke pintu toko antik (scene 3 3D) → scene 4, memudar ke cahaya hangat dari dalam toko
    onStreetDone: () => goTo(4, { fade: 'white' }),
  }));
  return worldPromise;
}

/* ---------------- Scene controller ---------------- */
let current = 0;
let active2d = null;
let gctx = null; // gsap.context untuk scene 2D aktif
let busy = false;

// Scene 3 (jalan Surabaya), scene 4 (toko antik) & scene 11–12 (bola + TV CRT, masih di toko yang sama) tampil 3D;
// kalau WebGL / modul 3D gagal → otomatis pakai versi 2D (scenes2d.js)
const is3D = (n) => n >= 3 && n <= 12;

function mount2D(n) {
  el.gl.hidden = true;
  el.stage.hidden = false;
  document.body.dataset.mode = '2d';
  const key = n === 12 ? 11 : n;
  const live = () => current === n;
  const ctx = {
    next: (opts) => live() && goTo(n === 4 ? 5 : n + 1, opts),
    caption: (t) => live() && caption(t),
    showAction: (l, fn, opts) => live() && showAction(l, fn, opts),
    setStage: (k) => live() && setStage(k),
    confetti,
    restart: () => goTo(1),
    at12: n === 12,
  };
  const scene = SCENES_2D[key](ctx);
  active2d = scene;
  el.stage.append(scene.el);
  setStage(key);
  gctx = gsap.context(() => {});
  requestAnimationFrame(() => gctx?.add(() => scene.enter?.()));
}

// force (debug): boleh memotong transisi yang sedang berjalan. Transisi lama berhenti di `stale()` berikutnya.
let navId = 0;
async function goTo(n, { fade: fadeColor = 'black', force = false } = {}) {
  if (busy && !force) return;
  busy = true;
  const id = ++navId;
  const stale = () => id !== navId;
  if (force) gsap.killTweensOf(el.fader);
  if (n > 2) audio.sfx('whoosh');   // tanpa whoosh saat masuk scene 1 dan 2
  await fade(1, fadeColor);
  if (stale()) return;

  // bongkar scene lama (termasuk semua suaranya: one-shot, loop event, ambience)
  audio.stopScene();
  clearConfetti();
  if (n === 10 && stage >= 11) (await worldPromise?.catch(() => null))?.leaveShop?.();   // mundur dari scene 11/12 (mis. "Lihat ucapan"): hentikan video, TV, bola, timer tertunda
  if (stale()) return;
  active2d?.exit?.();
  gctx?.revert();
  active2d = null; gctx = null;
  el.stage.replaceChildren();
  cancelNote?.();
  hideAction(); hint(null); counter(null); hideEnd(); hideRestart();
  const showRestart = n === 10 && fromGreeting;   // putaran kedua (lewat Lihat ucapan)
  if (n !== 10) fromGreeting = false;

  current = n;
  if (is3D(n)) {
    el.stage.hidden = true;
    el.gl.hidden = false;
    document.body.dataset.mode = '3d';
    let world = null;
    try {
      world = await getWorld();
      if (stale()) return;
      world.start();
      if (n === 3) {
        world.enterStreet();   // melempar error kalau jalan 3D tidak bisa dibangun → cadangan 2D di bawah
        setStage(3);
      } else if (n === 4) {
        world.enterShop();
        setStage(4);
      } else if (n >= 11) {
        const run = world.enterTV(n);   // melempar error kalau toko 3D tidak ada → cadangan 2D di bawah
        setStage(n);
        run.catch((err) => console.error(err));
      } else {
        setStage(n);
        world.enterStage(n).catch((err) => console.error(err));
      }
    } catch (err) {
      console.error(err);
      if (n === 3 || n === 4 || n >= 11) {
        console.warn('Scene 3D gagal, memakai versi 2D.');
        world?.stop();
        mount2D(n);
      } else {
        showError('Gagal memuat scene 3D. Cek koneksi internet lalu muat ulang halaman.');
      }
    }
  } else {
    (await worldPromise?.catch(() => null))?.stop();
    if (stale()) return;
    mount2D(n);
  }

  await fade(0, fadeColor, 0.6);
  if (stale()) return;
  if (showRestart) { restartBtn.disabled = false; restartBtn.hidden = false; gsap.fromTo(restartBtn, { opacity: 0, y: -10 }, { opacity: 1, y: 0, duration: 0.4, clearProps: 'transform' }); }
  busy = false;
}

function showError(msg) {
  el.error.replaceChildren(
    h('p', {}, msg),
    h('button', { class: 'btn', onclick: () => location.reload() }, 'Muat ulang'));
  el.error.hidden = false;
}

/* ---------------- Audio (musik, ambience, SFX: js/audio.js + js/audio-manifest.js) ---------------- */
// Tombol mute lama dipakai ulang untuk semua bus audio.
// Ikon Lucide "volume-2" (suara nyala) / "volume-off" (mati) — lucide.dev. Tombol berada di sebelah kanan tombol layar penuh.
{
  const svg = (paths) => `<svg class="fs-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const VOL_ON = svg('<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>');
  const VOL_OFF = svg('<path d="M16 9a5 5 0 0 1 .95 2.293"/><path d="M19.364 5.636a9 9 0 0 1 1.889 9.96"/><path d="m2 2 20 20"/><path d="m7 7-.587.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298V11"/><path d="M9.828 4.172A.686.686 0 0 1 11 4.657v.686"/>');
  const syncMute = () => {
    const m = audio.isMuted();
    el.mute.classList.toggle('is-muted', m);
    el.mute.innerHTML = m ? VOL_OFF : VOL_ON;
    el.mute.setAttribute('aria-label', m ? 'Nyalakan suara' : 'Matikan suara');
  };
  el.mute.hidden = false;
  syncMute();
  el.mute.addEventListener('click', () => { audio.setMuted(!audio.isMuted()); syncMute(); });
}

/* ---------------- Layar penuh ---------------- */
// Tombol layar penuh di pojok kiri atas (juga tombol F). Ikon Lucide "expand" / "shrink" (lucide.dev).
// Disembunyikan kalau browser tak mendukung (mis. iPhone Safari).
{
  const svg = (paths) => `<svg class="fs-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const FS_EXPAND = svg('<path d="m21 21-6-6m6 6v-4.8m0 4.8h-4.8"/><path d="M3 16.2V21m0 0h4.8M3 21l6-6"/><path d="M21 7.8V3m0 0h-4.8M21 3l-6 6"/><path d="M3 7.8V3m0 0h4.8M3 3l6 6"/>');
  const FS_SHRINK = svg('<path d="m15 15 6 6m-6-6v4.8m0-4.8h4.8"/><path d="M9 19.8V15m0 0H4.2M9 15l-6 6"/><path d="M15 4.2V9m0 0h4.8M15 9l6-6"/><path d="M9 4.2V9m0 0H4.2M9 9 3 3"/>');
  const fsBtn = $('fsBtn'), root = document.documentElement;
  const request = root.requestFullscreen ?? root.webkitRequestFullscreen;
  const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
  const isFs = () => !!(document.fullscreenElement ?? document.webkitFullscreenElement);
  if (fsBtn && request && document.fullscreenEnabled !== false) {
    fsBtn.hidden = false;
    const toggle = () => { try { (isFs() ? exit.call(document) : request.call(root))?.catch?.(() => {}); } catch { /* diabaikan */ } };
    const sync = () => {
      fsBtn.classList.toggle('is-on', isFs());
      fsBtn.innerHTML = isFs() ? FS_SHRINK : FS_EXPAND;
      fsBtn.setAttribute('aria-label', isFs() ? 'Keluar layar penuh' : 'Layar penuh');
    };
    // Situs ini hanya untuk mode mendatar: di layar sentuh, begitu masuk layar penuh kunci orientasi ke landscape
    // (Android Chrome; iPhone Safari tidak mendukung → di sana penjaga orientasi (.rotate-guard) yang menutup layar potret)
    const lockLandscape = () => {
      if (!matchMedia('(pointer: coarse)').matches) return;
      if (isFs()) screen.orientation?.lock?.('landscape')?.catch?.(() => {});
      else screen.orientation?.unlock?.();
    };
    // ✕ layar penuh = satu-satunya tombol ✕ saat video TV: keluar layar penuh SEKALIGUS menutup video (finish → video berhenti, suara game kembali, zoom TV keluar)
    fsBtn.addEventListener('click', () => { if (isFs()) closeActiveTVPlayer(); toggle(); });
    const onFsChange = () => { sync(); lockLandscape(); if (!isFs()) closeActiveTVPlayer(); };   // juga saat keluar lewat Escape bawaan browser
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    // di HP: tap pertama di scene 0 (dan "Mulai Perjalanan") sekaligus masuk layar penuh + kunci landscape (butuh sentuhan pengguna)
    if (matchMedia('(pointer: coarse)').matches) {
      $('start')?.addEventListener('click', () => { if (!isFs()) toggle(); });   // tap pertama (scene 0) / "Mulai Perjalanan"
    }
    addEventListener('keydown', (e) => {
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) toggle();
    });
  }
}

/* ---------------- Jeda otomatis saat tab / aplikasi tidak aktif ---------------- */
// Semua <video>/<audio> (termasuk yang tidak ada di DOM, mis. video TV 3D) didaftarkan saat play(),
// lalu dijeda saat tab disembunyikan dan dilanjutkan saat kembali. Loop render 3D punya jeda sendiri (world3d.js).
const mediaSeen = new Set();
const mediaPaused = new Set();
const nativePlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function (...args) { mediaSeen.add(this); return nativePlay.apply(this, args); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    for (const m of mediaSeen) if (!m.paused && !m.ended) { m.pause(); mediaPaused.add(m); }
    if (!params.has('debug')) gsap.globalTimeline.pause();
  } else {
    for (const m of mediaPaused) m.play().catch(() => {});
    mediaPaused.clear();
    gsap.globalTimeline.resume();
  }
});

/* ---------------- Start ---------------- */
const params = new URLSearchParams(location.search);
const startScene = Math.min(TOTAL, Math.max(1, parseInt(params.get('scene') ?? '1', 10) || 1));

let started = false;
// Dunia 3D dimuat saat scene 0 sudah diam (Gasing sudah turun, tombol tampil), bukan saat tombol diklik
const preloadWorld = () => getWorld().catch((err) => console.warn('3D preload gagal:', err));
let preloadTimer = null;   // baru dipasang saat intro dimulai (setelah tap pertama): sebelum itu tidak ada timer apa pun yang berjalan
scene0.introDone.then(() => {
  if (started) return;
  clearTimeout(preloadTimer);
  preloadTimer = setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(preloadWorld, { timeout: 2000 }) : preloadWorld()), 1200);
});

async function begin(n) {
  if (started) return;
  started = true;
  audio.unlock().then(() => audio.sfx('btn_press'));   // klik "Mulai Perjalanan" (atau debug); harus di dalam gestur (aturan autoplay iOS)
  el.startBtn.disabled = true;
  clearTimeout(preloadTimer);   // jangan memuat dunia 3D saat Gasing sedang berjalan masuk: main thread terkunci ±0,7 dtk → animasi macet
  const entering = scene0.enter();   // Gasing berbalik & berjalan masuk stasiun
  await entering;
  preloadWorld();   // kalau belum termuat saat scene 0 diam, muat sekarang (selama scene 2D)
  gsap.to(el.start, { opacity: 0, duration: 0.5, onComplete: () => { scene0.destroy(); el.start.remove(); } });
  goTo(n);
}
el.startBtn.addEventListener('click', () => begin(startScene));

/* ---------------- Debug mode (?debug) ---------------- */
if (params.has('debug')) {
  gsap.ticker.lagSmoothing(0); // animasi tetap normal di tab latar

  const debugJump = (n, { force = false } = {}) => {
    n = Math.min(TOTAL, Math.max(0, n));
    const url = new URL(location.href);
    if (n === 0) {
      // scene 0 = halaman pembuka: hanya ada sebelum perjalanan dimulai → muat ulang tanpa ?scene
      if (!started && !force) return;
      url.searchParams.delete('scene');
      location.href = url;
      return;
    }
    if (!started) return begin(n);
    if (n === stage && !force) return;
    url.searchParams.set('scene', n);          // reload tetap di scene ini
    history.replaceState(null, '', url);
    goTo(n, { force: true });
  };

  debugPanel = createDebugPanel({
    total: TOTAL, titles: TITLES,
    getScene: () => stage, jump: debugJump,
    onSkipFadeChange: (v) => { skipFade = v; },
  });
  debugPanel.update(stage);
  createAudioIndicator({ getScene: () => stage, titles: TITLES });   // nama file audio aktif (hanya ?debug)
  window.__debug = { jump: debugJump, get scene() { return stage; } };
}
