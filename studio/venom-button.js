import { createVenom, DEFAULT_PHYSICS } from './vendor/venom-framer.js?v=20261209-white5';

// Keep the site's real links and layout; let the original Framer engine own
// the liquid surface, tendrils, and lighting. Text stays in the DOM so it
// remains sharp independently of the WebGL surface resolution.
document.querySelectorAll('.venom-btn').forEach(link => {
  const nav = Boolean(link.closest('.site-nav'));
  const bounds = link.getBoundingClientRect();
  const font = getComputedStyle(link);
  const slot = document.createElement('span');
  slot.className = 'venom-slot';
  slot.style.width = `${bounds.width}px`;
  slot.style.height = `${bounds.height}px`;
  link.before(slot);

  const stage = document.createElement('span');
  stage.className = 'venom-stage';
  slot.append(stage);
  stage.append(link);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);

  const options = {
    text: link.textContent.trim(),
    fontCss: `${font.fontStyle} ${font.fontWeight} {px} ${font.fontFamily}`,
    labelSize: nav ? 15 : 19,
    buttonHeight: nav ? 44 : 60,
    sidePadding: nav ? 24 : 30,
    customCursor: false,
    renderLabel: false,
    // Render twice the physical display resolution, then let the browser
    // downsample the surface. Subpixel tendrils need more than native DPR.
    minPixelRatio: Math.min(devicePixelRatio || 1, 2) * 2,
    quality: 'high',
    physics: DEFAULT_PHYSICS,
  };
  link.setAttribute('aria-label', options.text);

  let engine = null;
  let retries = 0;
  const sizeObserver = new ResizeObserver(() => {
    if (!link.classList.contains('live')) return;
    slot.style.width = link.style.width;
    slot.style.height = link.style.height;
  });
  sizeObserver.observe(link);

  function fallback() {
    engine?.destroy();
    engine = null;
    canvas.hidden = true;
    canvas.style.display = 'none';
    link.classList.remove('live');
    link.removeAttribute('style');
    stage.style.cursor = '';
  }

  function mount() {
    canvas.hidden = false;
    canvas.style.display = '';
    try {
      engine = createVenom(stage, canvas, link, options, {
        onFail: fallback,
        onLost: () => {
          fallback();
          if (retries++ < 3) requestAnimationFrame(mount);
        },
      });
      if (engine) link.classList.add('live');
      else fallback();
    } catch (error) {
      console.warn('[VenomButton]', error);
      fallback();
    }
  }

  mount();
  // The Framer engine consumes Enter/Space for its press animation. Complete
  // that keyboard action by activating the site's anchor on release.
  link.addEventListener('keyup', event => {
    if (engine && (event.key === 'Enter' || event.key === ' ')) link.click();
  });
  addEventListener('pagehide', event => {
    if (event.persisted) return;
    sizeObserver.disconnect();
    engine?.destroy();
  });
});
