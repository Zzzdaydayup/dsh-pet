
    /** 内联 SVG 图标（不用 mask/data URI，避免被页面 CSP 拦掉） */
    const ICON_PATHS = {
      play: ['M8 5v14l11-7z'],
      pause: ['M6 5h4v14H6zM14 5h4v14h-4z'],
      close: ['M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z'],
      skip: ['M6 5l10 7-10 7zM18 5h2.5v14H18z'],
      pin: ['M12 2a7 7 0 0 0-7 7c0 5.1 7 13 7 13s7-7.9 7-13a7 7 0 0 0-7-7zm0 9.6A2.6 2.6 0 1 1 12 6.4a2.6 2.6 0 0 1 0 5.2z'],
  gift: ['M3 9.5h18V12H3zM4.5 12h15v9h-15zM10 9.5h4v11.5h-4zM12 9.5C10 9.5 7 9 7 6.8 7 5.5 8 4.5 9.3 4.5c2.2 0 2.7 3 2.7 5zm0 0c2 0 5-.5 5-2.7 0-1.3-1-2.3-2.3-2.3-2.2 0-2.7 3-2.7 5z'],
      bell: ['M12 3a5 5 0 0 0-5 5v3.6l-1.6 2.6a1 1 0 0 0 .85 1.5h11.5a1 1 0 0 0 .85-1.5L17 11.6V8a5 5 0 0 0-5-5Zm0 17a2.6 2.6 0 0 0 2.55-2h-5.1A2.6 2.6 0 0 0 12 20Z'],
      bellOff: ['M4 4l16 16', 'M9.5 8a2.5 2.5 0 0 1 5 0v2', 'M6.8 15.5 8 13.6V11', 'M9.5 18h5a2.6 2.6 0 0 1-5 0Z'],
      bowl: ['M3 11h18a9 9 0 0 1-18 0z', 'M8 6.2h2.2v3.4H8zM12.9 5.2h2.2v4.4h-2.2zM17 6.2h2v3.4h-2z'],
      drop: ['M12 2.6c3.5 4.3 6 7.4 6 10.4a6 6 0 0 1-12 0c0-3 2.5-6.1 6-10.4z'],
    };

    const Ico = (name, opts) => {
      const o = opts || {};
      const size = o.size || 14;
      const paths = ICON_PATHS[name] || [];
      return h(
        'svg',
        {
          key: o.key,
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'currentColor',
          style: { flex: '0 0 auto', display: 'block', color: o.color || 'inherit' },
          'aria-hidden': 'true',
        },
        ...paths.map((d, i) => h('path', { key: i, d })),
      );
    };
