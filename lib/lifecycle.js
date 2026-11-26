/**
 * 单实例权威（SPEC-C1）
 *
 * 本插件历史上有 5 套互相重叠的"我还是不是活的"判定：
 *   disposed / poseAlive(globalThis.__poseInst) / __spgInst+__spgSelfId
 *   / __spgSaveToken / __spgInstToken+instanceActiveHook
 * 它们各自在不同时刻被放宽或收紧，导致"修好一个门、另一个门失效"。
 *
 * 现在只留一处：Lifecycle。任何门（落盘、tick、菜单、点击、姿态投递）都只问
 * `life.isActive()`。新实例创建时自动取代旧实例，旧实例的定时器再触发也只会拿到 false。
 *
 * 为什么用 globalThis + Symbol.for 存注册表：热重载时如果模块被重新求值，模块作用域就
 * 不再是同一个对象；只有进程级上、按符号取到的注册表能保证"全局只有一个当前实例"。
 */

const REGISTRY = Symbol.for('dsh-pet-games.lifecycle.registry');

/** @returns {{epoch:number, current:any}} */
function registry() {
  let r = globalThis[REGISTRY];
  if (!r || typeof r !== 'object') {
    r = { epoch: 0, current: null };
    Object.defineProperty(globalThis, REGISTRY, { value: r, configurable: true, writable: true, enumerable: false });
  }
  return r;
}

export class Lifecycle {
  /**
   * 创建一个新实例并**立即取代**旧实例。必须在 apply() 的最早期创建。
   * @param {string} [tag] 调试用前缀
   */
  constructor(tag = 'spg') {
    const r = registry();
    this.tag = String(tag);
    this.epoch = ++r.epoch;
    this.createdAt = Date.now();
    this.id = this.tag + '#' + this.epoch + '#' + this.createdAt.toString(36);
    this.closed = false;
    this.closedAt = 0;
    this.closedReason = '';
    this.supersededAt = 0;

    const prev = r.current;
    if (prev && prev !== this && !prev.closed) {
      prev.closed = true;
      prev.closedAt = Date.now();
      prev.closedReason = 'superseded-by:' + this.id;
      prev.supersededAt = prev.closedAt;
    }
    r.current = this;
  }

  /** 我是注册表里当前那一个（不管是否已关闭） */
  isCurrent() {
    return registry().current === this;
  }

  /**
   * 唯一的"我可以干活吗"判定：
   *   · 没被 close（插件层面卸载）
   *   · 仍然是当前实例（没被热重载的新实例取代）
   */
  isActive() {
    return !this.closed && registry().current === this;
  }

  /** 关闭自己。重复调用安全；返回本次是否真的关闭了。 */
  close(reason = 'dispose') {
    if (this.closed) return false;
    this.closed = true;
    this.closedAt = Date.now();
    this.closedReason = String(reason);
    if (registry().current === this) registry().current = null;
    return true;
  }

  /** 给 /state 排障用的快照 */
  snapshot() {
    return {
      id: this.id,
      epoch: this.epoch,
      active: this.isActive(),
      closed: this.closed,
      closedReason: this.closedReason,
      closedAt: this.closedAt,
      supersededAt: this.supersededAt,
      createdAt: this.createdAt,
    };
  }
}

/** 当前活动实例（没有就是 null）。仅供排障与测试。 */
export function currentLifecycle() {
  return registry().current;
}
