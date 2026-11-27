;(() => {
  const API = '/sharkpig-games';
  const PET_NAME = '鲨猪';
  const PANEL_W = 208;
  const PANEL_H_EST = 190;

  // 多宠物：记住最后交互的那只，面板跟着它走（而不是永远第一只）
  let lastPetRoot = null;
  let petElCache = null;
  try {
    document.addEventListener('pointerdown', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('.dsh-pet-root') : null;
      if (t) { lastPetRoot = t; petElCache = t; }
    }, true);
  } catch { /* ignore */ }
