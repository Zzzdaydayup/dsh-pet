    /** 渲染出错时兜底：不要再让整个面板直接消失（之前 img 带子节点就整块挂了） */
    const BoundaryBase = React.Component || class {};
    class PanelBoundary extends BoundaryBase {
      constructor(props) {
        super(props);
        this.state = { error: '' };
      }
      static getDerivedStateFromError(err) {
        return { error: String((err && err.message) || err) };
      }
      componentDidCatch(err) {
        console.error('[sharkpig-games] 面板渲染出错：', err);
      }
      render() {
        if (this.state.error) {
          return h(
            'div',
            {
              style: {
                position: 'fixed',
                right: 16,
                bottom: 16,
                zIndex: 2147483000,
                padding: '6px 10px',
                borderRadius: 10,
                background: 'rgba(224,49,49,0.92)',
                color: '#fff',
                fontSize: 12,
                fontFamily: 'inherit',
                pointerEvents: 'auto',
              },
            },
            '面板出错了：' + this.state.error.slice(0, 60),
          );
        }
        return this.props.children;
      }
    }

    function apply(ctx) {
      try {
        ctx.slots.inject('shell.overlay', function* () {
          yield ctx.slots.register({ name: 'shell.overlay', id: 'sharkpig-games', order: 40 }, () =>
            h(PanelBoundary, null, h(Panels, null)),
          );
        });
      } catch (err) {
        console.error('[sharkpig-games] 槽位注册失败：', err);
      }
    }

    return { apply, inject: ['slots'], name: 'sharkpig-games' };
  }

  window.__ModuleLoader__.load({
    id: 'dsh-pet-games',
    factory: (require) => {
      try {
        return build(require);
      } catch (err) {
        console.error('[sharkpig-games] 客户端初始化失败，已降级：', err);
        return { name: 'sharkpig-games', inject: [], apply() {} };
      }
    },
  });
})();
