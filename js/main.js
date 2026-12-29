// ===== Overdrive Football — boot =====
'use strict';

window.addEventListener('DOMContentLoaded', () => {
  Game.init(document.getElementById('gameCanvas'), document.getElementById('gameOverlay'), document.getElementById('gameHint'));
  const pb = document.getElementById('pauseBtn');
  pb.addEventListener('mousedown', (e) => e.preventDefault()); // never keep focus, or SPACE would re-open the menu
  pb.addEventListener('click', () => {
    pb.blur();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
  const fb = document.getElementById('fullBtn');
  if (!Full.can) fb.remove();
  else { fb.addEventListener('mousedown', (e) => e.preventDefault()); fb.addEventListener('click', () => { fb.blur(); Full.toggle(); }); }
  UI.init();
  UI.title();
  Replays.init();
  Cloud.init();
});
