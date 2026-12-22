(function () {
  try {
    var stored = localStorage.getItem('checkline-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme =
      stored === 'light' || stored === 'dark'
        ? stored
        : prefersDark
          ? 'dark'
          : 'light';
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {}
})();
