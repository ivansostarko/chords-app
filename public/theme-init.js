// Applies saved / preferred colour theme before first paint (prevents a flash).
(function () {
  try {
    var t = JSON.parse(localStorage.getItem('chords:theme'));
    if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
  } catch (e) {}
})();
