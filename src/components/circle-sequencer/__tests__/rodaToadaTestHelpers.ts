import { instrumentsConfig } from '../../../data';

export function makeToadaCanvasSpy(px = 1200) {
  const drawAlphas: number[] = [];
  const strokeAlphas: number[] = [];
  const drawnRadii: number[] = [];
  let clips = 0;
  let arcs = 0;
  const stack: number[] = [];
  const noop = () => {};
  const ctx: any = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    strokeStyle: '',
    fillStyle: '',
    font: '',
    save() { stack.push(this.globalAlpha); },
    restore() { if (stack.length > 0) this.globalAlpha = stack.pop()!; },
    setTransform: noop,
    translate: noop,
    scale: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    rect: noop,
    fill: noop,
    setLineDash: noop,
    fillText: noop,
    strokeText: noop,
    clearRect: noop,
    arc(_x: number, _y: number, r: number) {
      arcs++;
      drawnRadii.push(r);
    },
    stroke() { strokeAlphas.push(Number(this.globalAlpha.toFixed(4))); },
    clip() { clips++; },
    drawImage() { drawAlphas.push(Number(this.globalAlpha.toFixed(4))); },
  };
  return {
    canvas: { width: px, height: px, getContext: () => ctx } as unknown as HTMLCanvasElement,
    ctx: ctx as CanvasRenderingContext2D,
    drawAlphas,
    strokeAlphas,
    drawnRadii,
    getClips: () => clips,
    getArcs: () => arcs,
    reset() {
      drawAlphas.length = 0;
      strokeAlphas.length = 0;
      drawnRadii.length = 0;
      clips = 0;
      arcs = 0;
    },
  };
}

export function makeToadaTracksFixture(puxPatterns: any[], coroPatterns: any[]) {
  const puxIdx = instrumentsConfig.findIndex((i) => i.id === 'puxador');
  const coroIdx = instrumentsConfig.findIndex((i) => i.id === 'coro');
  const pux: any = {
    id: 10,
    instrumentIdx: puxIdx,
    customName: 'Puxador',
    isMute: false,
    isSolo: false,
    isHidden: false,
    patterns: puxPatterns,
  };
  const coro: any = {
    id: 11,
    instrumentIdx: coroIdx,
    customName: 'Coro',
    isMute: false,
    isSolo: false,
    isHidden: false,
    patterns: coroPatterns,
  };
  const bus: any = {
    id: 99,
    instrumentIdx: puxIdx,
    customName: 'Toada',
    isBusFolder: true,
    isMute: false,
    isSolo: false,
    isHidden: false,
    patterns: [],
  };
  return {
    pux,
    coro,
    bus,
    puxInst: instrumentsConfig[puxIdx],
    coroInst: instrumentsConfig[coroIdx],
  };
}
