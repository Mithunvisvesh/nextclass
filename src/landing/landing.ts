// Landing page behaviour. The page is complete without this script: it adapts
// the buttons to the visitor's device, shows the latest version, and drives the
// scroll and pointer effects. No animation library; the motion is CSS.

const RELEASES_API = 'https://api.github.com/repos/Mithunvisvesh/nextclass/releases/latest';

const root = document.documentElement;
// Only now that this script is running may CSS hide content for scroll effects.
root.classList.add('live');
const still = root.classList.contains('still');
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// ---------------------------------------------------------------- device

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (isIOS) {
  // The APK is Android-only: lead with the web app instead (styled by `.ios`).
  root.classList.add('ios');
  document.getElementById('ios-notice')?.removeAttribute('hidden');
}

// ---------------------------------------------------------------- release

interface Release {
  tag_name: string;
  published_at: string;
  assets: { name: string; size: number }[];
}

async function showLatestRelease() {
  const meta = document.getElementById('release-meta');
  if (!meta) return;
  try {
    const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) return; // keep the static text
    const release = (await res.json()) as Release;
    const apk = release.assets.find(a => a.name === 'NextClass.apk');
    if (!apk) return;
    const date = new Date(release.published_at).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const mb = (apk.size / (1024 * 1024)).toFixed(0);
    meta.textContent = `Version ${release.tag_name.replace(/^v/, '')} · ${mb} MB · ${date} · Android 7.0 or later`;
  } catch {
    // Offline or rate-limited: keep the static text.
  }
}
showLatestRelease();

// -------------------------------------------------------------------- nav

const nav = document.getElementById('nav');
const onScrollNav = () => nav?.classList.toggle('scrolled', window.scrollY > 24);

// ------------------------------------------------------------- statement

// Split the statement into words that light up as it scrolls through view.
const words = document.getElementById('words');
let wordEls: HTMLElement[] = [];
if (words && !still) {
  const text = words.textContent ?? '';
  words.textContent = '';
  wordEls = text.split(/\s+/).filter(Boolean).map((w, i) => {
    const span = document.createElement('span');
    span.className = 'w';
    span.textContent = w;
    if (i > 0) words.append(' ');
    words.append(span);
    return span;
  });
}

function updateWords() {
  if (!words || wordEls.length === 0) return;
  const r = words.getBoundingClientRect();
  const vh = window.innerHeight;
  // 0 when the paragraph's top is at 75% of the screen, 1 when its bottom reaches 45%.
  const start = vh * 0.75;
  const end = vh * 0.45;
  const p = (start - r.top) / (start - end + r.height);
  const lit = Math.round(Math.min(1, Math.max(0, p)) * wordEls.length);
  wordEls.forEach((el, i) => el.classList.toggle('lit', i < lit));
}

// ------------------------------------------------------------------ story

// The section is tall and its inner panel sticky; scroll position picks the step.
const story = document.getElementById('story');
const steps = Array.from(document.querySelectorAll<HTMLElement>('.step'));
const shots = Array.from(document.querySelectorAll<HTMLElement>('.story .shot'));
const bars = Array.from(document.querySelectorAll<HTMLElement>('.progress b'));
const storyPhone = document.getElementById('storyPhone');
let currentStep = -1;

function updateStory() {
  if (!story || steps.length === 0) return;
  const r = story.getBoundingClientRect();
  const travel = story.offsetHeight - window.innerHeight;
  if (travel <= 0) return;
  const p = Math.min(1, Math.max(0, -r.top / travel));
  const n = steps.length;
  const step = Math.min(n - 1, Math.floor(p * n));
  bars.forEach((b, i) => b.style.setProperty('--p', String(Math.min(1, Math.max(0, p * n - i)))));
  if (step === currentStep) return;
  currentStep = step;
  steps.forEach((el, i) => {
    el.classList.toggle('is-active', i === step);
    el.classList.toggle('is-past', i < step);
    el.setAttribute('aria-hidden', String(i !== step));
  });
  shots.forEach((el, i) => el.classList.toggle('is-active', i === step));
  storyPhone?.setAttribute('data-at', String(step));
}

// ---------------------------------------------------------------- scroll

let ticking = false;
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    onScrollNav();
    updateWords();
    updateStory();
  });
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();

// --------------------------------------------------------------- reveals

const reveal = new IntersectionObserver(
  entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      reveal.unobserve(e.target);
    }
  },
  { rootMargin: '0px 0px -10% 0px' },
);
document.querySelectorAll('.rv').forEach(el => reveal.observe(el));

// Numbers count up once they're on screen.
const counter = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    counter.unobserve(e.target);
    const el = e.target as HTMLElement;
    const to = Number(el.dataset.count);
    if (still || !Number.isFinite(to)) continue;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 1200);
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
});
document.querySelectorAll('[data-count]').forEach(el => counter.observe(el));

// --------------------------------------------------------------- pointer

if (finePointer && !still) {
  // The hero's phones tilt toward the pointer, and a soft light follows it.
  const hero = document.getElementById('hero');
  const fan = document.getElementById('fan');
  hero?.addEventListener('pointermove', e => {
    const r = hero.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    fan?.style.setProperty('--ry', `${(x * 14).toFixed(2)}deg`);
    fan?.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`);
    hero.style.setProperty('--sx', `${e.clientX - r.left}px`);
    hero.style.setProperty('--sy', `${e.clientY - r.top}px`);
  });
  hero?.addEventListener('pointerleave', () => {
    fan?.style.setProperty('--ry', '0deg');
    fan?.style.setProperty('--rx', '0deg');
  });
}

if (finePointer) {
  // Cards light up where the pointer is.
  document.querySelectorAll<HTMLElement>('.glow-card').forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });
}

// --------------------------------------------------------------- gallery

const track = document.getElementById('track');
document.querySelectorAll<HTMLButtonElement>('[data-scroll]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!track) return;
    const slide = track.querySelector<HTMLElement>('.slide');
    const step = slide ? slide.offsetWidth + 20 : track.clientWidth * 0.8;
    track.scrollBy({ left: Number(btn.dataset.scroll) * step, behavior: still ? 'auto' : 'smooth' });
  });
});
