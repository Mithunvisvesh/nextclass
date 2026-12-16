// Landing page behaviour. The page works without this script; it only
// adapts the buttons to the visitor's device and shows the latest version.

const RELEASES_API = 'https://api.github.com/repos/Mithunvisvesh/nextclass/releases/latest';

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

if (isIOS) {
  // The APK is Android-only: lead with the web app instead.
  document.getElementById('ios-notice')?.removeAttribute('hidden');
  document.getElementById('download-apk')?.classList.replace('btn-primary', 'btn-secondary');
  document.getElementById('open-web')?.classList.replace('btn-secondary', 'btn-primary');
}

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
