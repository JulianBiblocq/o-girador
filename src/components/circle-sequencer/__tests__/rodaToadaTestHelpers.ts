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

export function makeCanvasTextSpy() {
  const texts: Array<{ text: string; fillStyle: string; alpha: number; y: number }> = [];
  const noop = () => {};
  const ctx: any = {
    globalAlpha: 1,
    shadowBlur: 0,
    shadowColor: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    save: noop,
    restore: noop,
    beginPath: noop,
    arc: noop,
    rect: noop,
    fill: noop,
    stroke: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    measureText: (t: string) => ({ width: t.length * 10 }),
    fillText(text: string, _x: number, y: number) {
      texts.push({ text, fillStyle: String(this.fillStyle), alpha: this.globalAlpha, y });
    },
  };
  return { ctx: ctx as CanvasRenderingContext2D, texts };
}

export function makeBareSyllablePattern(id: number, tokens: string[], note = 'C4') {
  const activeSteps: Array<string | number> = Array(16).fill(0);
  const lyrics: string[] = Array(16).fill('');
  const notes: string[] = Array(16).fill('');
  tokens.forEach((tok, idx) => {
    activeSteps[idx] = 'P';
    lyrics[idx] = tok;
    notes[idx] = note;
  });
  return {
    id,
    steps: 16,
    cantadorPatternId: `cant-${id}`,
    activeSteps,
    lyrics,
    notes,
    measureAssignments: [true],
  };
}

export function makeCantadorAssignedMaracaRawPattern() {
  return {
    id: 'cant-assigned-3',
    measuresCount: 1,
    grammarVersion: 2,
    assignedLyricsText: "A maracá e'o tambor",
    mainSteps: ['A', 'ma', 'ra', 'cá', "e'o", 'tam', 'bor'].map((syllable) => ({
      active: true,
      note: 'C4',
      syllable,
    })),
  };
}
