
  function build(require) {
    const React = require('react');
    const { useState, useEffect, useRef } = React;
    const h = React.createElement;

    const fmt = (ms) => {
      const t = Math.max(0, Math.round(ms / 1000));
      return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    // 食材插图（静态资源，由宿主 /pic/ 提供）；加载失败回退到 emoji
    const foodPic = (key) => API + '/pic/' + key + '.png';
    const foodImg = (key, size, emoji) =>
      h(
        'span',
        { style: { position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size } },
        h('img', {
          key: key,            // 换食材时强制重建节点，避免上一次 onError 留下的 display:none 被复用
          src: foodPic(key),
          alt: '',
          draggable: false,
          onError: (e) => {
            e.currentTarget.style.display = 'none';
            const sib = e.currentTarget.nextSibling;
            if (sib) sib.style.display = 'inline';
          },
          style: { width: '100%', height: '100%', padding: '14%', objectFit: 'contain', display: 'block', mixBlendMode: 'multiply' },
        }),
        h('span', { style: { display: 'none', fontSize: size * 0.8, lineHeight: 1 } }, emoji),
      );

    function findPetRect() {
      // 缓存的节点还活着且可见，就继续用它：两只同名宠物之间不会来回跳
      if (petElCache && petElCache.isConnected) {
        const r0 = petElCache.getBoundingClientRect();
        if (r0 && r0.width >= 8 && r0.height >= 8) {
          return { top: r0.top, left: r0.left, w: r0.width, h: r0.height };
        }
      }
      if (lastPetRoot && lastPetRoot.isConnected) {
        const r1 = lastPetRoot.getBoundingClientRect();
        if (r1 && r1.width >= 8 && r1.height >= 8) {
          petElCache = lastPetRoot;
          return { top: r1.top, left: r1.left, w: r1.width, h: r1.height };
        }
      }
      const toRect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (!r || r.width < 8 || r.height < 8) return null;
        return { top: r.top, left: r.left, w: r.width, h: r.height };
      };
      // aria-label 挂在 .dsh-pet-hit 上，不在 .dsh-pet-root 上
      try {
        const hit = document.querySelector('.dsh-pet-hit[aria-label="' + PET_NAME + '"]');
        const got = toRect(hit && hit.closest ? hit.closest('.dsh-pet-root') : null);
        if (got) { petElCache = hit.closest('.dsh-pet-root'); return got; }
      } catch {
        /* ignore */
      }
      // 兜底：有多只宠物时优先挑标着名字的那只，而不是要求全局只有一只
      let all = [];
      try {
        all = Array.from(document.querySelectorAll('.dsh-pet-root'));
      } catch {
        all = [];
      }
      const named = all.filter((el) => el.querySelector('[aria-label="' + PET_NAME + '"]'));
      for (const el of named.length ? named : all) {
        const got = toRect(el);
        if (got) return got;
      }
      return null;
    }

    function createChime() {
      let ctx = null;
      const ensure = () => {
        if (ctx) return ctx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        return ctx;
      };
      const note = (freq, when, dur, gain) => {
        const ac = ensure();
        if (!ac) return;
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t0 = ac.currentTime + when;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g).connect(ac.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      };
      return {
        unlock() {
          const ac = ensure();
          if (ac && ac.state === 'suspended') void ac.resume();
        },
        play() {
          const ac = ensure();
          if (!ac) return;
          if (ac.state === 'suspended') void ac.resume();
          note(880, 0, 0.55, 0.22);
          note(1318.5, 0.16, 0.7, 0.18);
        },
      };
    }

