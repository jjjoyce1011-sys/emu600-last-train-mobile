/**
 * Lightweight live performance & render diagnostics overlay (toggle with P).
 * Measures real rendered frames per second (wall-clock interval) and displays the active FPS cap mode.
 */
export class PerfMonitor {
  constructor(el, renderer) {
    this.el = el;
    this.renderer = renderer;
    this.visible = true;
    this.frames = 0;
    this.accum = 0;
    this.fps = 60;
    this.frameMs = 16.7;
    this.fpsLimit = 60;
    this.lastSummary = { fps: 60, frameMs: 16.7, fpsLimit: 60, calls: 0, tris: 0, textures: 0, geometries: 0, heapMB: null };
  }

  setVisible(flag) {
    this.visible = flag;
    this.el.hidden = !flag;
  }

  setFpsLimit(limit) {
    this.fpsLimit = Number(limit) || 0;
    this.frames = 0;
    this.accum = 0;
  }

  getFpsModeLabel() {
    if (this.fpsLimit === 30) return '省電 30';
    if (this.fpsLimit === 60) return '上限 60';
    return '不限制';
  }

  update(dt, controller) {
    this.frames++;
    this.accum += dt;
    if (this.accum >= 0.45) {
      this.fps = Math.round(this.frames / this.accum);
      this.frameMs = Number(((this.accum / this.frames) * 1000).toFixed(1));
      this.frames = 0;
      this.accum = 0;

      const info = this.renderer.info;
      const heap = performance.memory
        ? `${(performance.memory.usedJSHeapSize / 1048576).toFixed(1)} MB`
        : 'N/A';

      this.lastSummary = {
        fps: this.fps,
        frameMs: this.frameMs,
        fpsLimit: this.fpsLimit,
        calls: info.render.calls,
        tris: info.render.triangles,
        textures: info.memory.textures,
        geometries: info.memory.geometries,
        heapMB: heap
      };

      if (this.visible && controller) {
        const door = controller.door || { closing: false, open: false, slide: 0 };
        const dState = door.closing
          ? '關門中'
          : door.open
            ? '開啟'
            : '關閉';
        let extra = '';
        if (controller.act5Line) {
          extra = `\nAct5    : ${controller.act5Line}`;
        }
        this.el.textContent =
          `FPS     : ${this.fps} (${this.frameMs} ms) [${this.getFpsModeLabel()}]\n` +
          `Draws   : ${info.render.calls}  |  Tris: ${info.render.triangles.toLocaleString()}\n` +
          `Mem     : ${info.memory.geometries} geo / ${info.memory.textures} tex / Heap ${heap}\n` +
          `Pos     : X ${Number(controller.x || 0).toFixed(2)}  Y ${Number(controller.y || 0).toFixed(2)}  Z ${Number(controller.z || 0).toFixed(2)}\n` +
          `Door    : ${dState} (${Math.round((door.slide || 0) * 100)}%)${extra}`;
      }
    }
  }
}
