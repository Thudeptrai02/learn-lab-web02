(function () {
  if (typeof window === 'undefined') return;

  // 1. Block right-click context menu on exam surfaces
  document.addEventListener('contextmenu', function (e) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault();
  });

  // 2. Block text copy/cut/drag on protected exam panes
  ['copy', 'cut', 'dragstart'].forEach(function (evName) {
    document.addEventListener(evName, function (e) {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
    });
  });

  // 3. Block common DevTools & Save/Print/View-Source shortcuts
  document.addEventListener('keydown', function (e) {
    const key = (e.key || '').toUpperCase();
    const ctrlOrCmd = e.ctrlKey || e.metaKey;
    if (
      key === 'F12' ||
      (ctrlOrCmd && e.shiftKey && (key === 'I' || key === 'J' || key === 'C')) ||
      (ctrlOrCmd && (key === 'U' || key === 'S' || key === 'P'))
    ) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }
  });

  // 4. Add no-select CSS protection & audio controlsList="nodownload"
  const style = document.createElement('style');
  style.textContent = `
    #left-pane, #right-pane, #ws-left-pane, #ws-right-pane, #passage-box {
      -webkit-user-select: none;
      -moz-user-select: none;
      user-select: none;
    }
    @media print {
      body { display: none !important; }
    }
  `;
  document.head.appendChild(style);

  // 5. Clear/reduce console snooping on production host
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!isLocal) {
    try {
      const noop = function () {};
      console.log = noop;
      console.info = noop;
      console.debug = noop;
      console.table = noop;
      console.dir = noop;
    } catch {}
  }

  // Ensure any audio elements prohibit native download control
  function hardenAudio() {
    document.querySelectorAll('audio').forEach(function (aud) {
      aud.setAttribute('controlsList', 'nodownload noplaybackrate');
      aud.setAttribute('oncontextmenu', 'return false');
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hardenAudio);
  } else {
    hardenAudio();
  }
})();
