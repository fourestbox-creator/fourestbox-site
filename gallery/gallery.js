// No right-click, drag or save-page on the photos. A screenshot can't be stopped; the watermark covers that.
const guard = e => { if (e.target.closest('main, .finale')) e.preventDefault(); };
document.addEventListener('contextmenu', guard);
document.addEventListener('dragstart', guard);
document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') e.preventDefault(); });

// The photo you click becomes the next page's opening photo: only that one carries the shared name.
document.addEventListener('click', e => {
  const link = e.target.closest('.pl a');
  if (!link) return;
  const hero = document.querySelector('.hero-img');
  if (hero) hero.style.viewTransitionName = 'none';
  link.querySelector('.pl-img').style.viewTransitionName = 'vt-hero';
});
// coming back with the browser's back button: clear the name again
addEventListener('pageshow', () => document.querySelectorAll('.pl-img, .hero-img').forEach(el => el.style.viewTransitionName = ''));
