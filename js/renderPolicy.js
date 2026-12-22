// 화면 갱신과 그림자 맵 갱신은 별개다. 느린 식힘·수축은 15Hz로도 이어진다.
export class RenderPolicy {
  constructor() {
    this.last = -Infinity;
    this.lastShadow = -Infinity;
    this.rendered = this.skipped = this.shadows = 0;
    this.invalidate();
  }

  invalidate() {
    this.dirty = this.forceShadow = true;
  }

  draw(now, active) {
    const moving = active || this.dirty;
    const draw = moving || this.moving || now - this.last >= 1000 / 15 - 0.5;
    this.continuous = !!(moving && this.moving);
    this.moving = moving;
    if (!draw) { this.skipped++; return false; }
    this.dirty = false;
    this.rendered++;
    this.last = now;
    return true;
  }

  shadow(level, changing) {
    const ended = !changing && this.changing;
    this.changing = changing;
    const update = level > 0 && (this.forceShadow || ended ||
      (changing && (level === 2 || this.rendered - this.lastShadow >= 3)));
    this.forceShadow = false;
    if (update) {
      this.lastShadow = this.rendered;
      this.shadows++;
    }
    return update;
  }
}

// ?perf에서만 드라이버 정보를 읽는다. ?perf&gpu는 별도 측정 시에만 타이머를 건다.
export class PerfDisplay {
  constructor(renderer, node, measureGPU) {
    this.node = node;
    this.renderer = renderer;
    const gl = this.gl = renderer.getContext();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpu = (debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER);
    this.timer = measureGPU && gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pending = [];
    this.node.classList.remove('hidden');
    this.reset();
  }

  reset() {
    this.start = this.last = performance.now();
    this.count = this.max = this.gpuTotal = this.gpuCount = 0;
  }

  begin() {
    if (!this.timer) return;
    const { gl, timer, pending } = this;
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) {
      for (const q of pending) gl.deleteQuery(q);
      pending.length = this.gpuCount = this.gpuTotal = 0;
    }
    while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = pending.shift();
      this.gpuTotal += gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      this.gpuCount++;
      gl.deleteQuery(q);
    }
    if (pending.length >= 12 || gl.getQuery(timer.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return;
    this.query = gl.createQuery();
    if (this.query) gl.beginQuery(timer.TIME_ELAPSED_EXT, this.query);
  }

  end(now, quality) {
    if (this.query) {
      this.gl.endQuery(this.timer.TIME_ELAPSED_EXT);
      this.pending.push(this.query);
      this.query = null;
    }
    const elapsed = now - this.start;
    this.max = Math.max(this.max, now - this.last);
    this.last = now;
    this.count++;
    if (elapsed < 750) return;
    const { triangles, calls } = this.renderer.info.render;
    const ms = elapsed / this.count;
    const gpuMs = this.gpuCount ? ' · GPU ' + (this.gpuTotal / this.gpuCount).toFixed(2) + ' ms' : '';
    this.node.textContent = `${Math.round(1000 / ms)} fps · 평균 ${ms.toFixed(1)} / 최대 ${this.max.toFixed(1)} ms\n` +
      `${quality} ×${this.renderer.getPixelRatio()} · 삼각형 ${triangles} · 호출 ${calls}\n${this.gpu}${gpuMs}`;
    this.reset();
    this.start = this.last = now;
  }
}
