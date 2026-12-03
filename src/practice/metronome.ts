export interface MetronomeBeat {
  bar: number;
  beat: number;
  countIn: boolean;
  stroke: string;
}

export class Metronome {
  private context: AudioContext | null = null;
  private timer = 0;
  private startedAt = 0;
  private stopped = true;

  constructor(private readonly onBeat: (beat: MetronomeBeat) => void) {}

  get elapsedSeconds(): number {
    return this.startedAt ? Math.max(0, Math.floor((Date.now() - this.startedAt) / 1000)) : 0;
  }

  async start(bpm: number, countInBars: number, pattern: string[], beatsPerBar = 4): Promise<void> {
    this.stop();
    this.startedAt = 0;
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) throw new Error('Metronome audio is not supported in this browser.');
    const context = new AudioContextClass();
    this.context = context;
    await context.resume();
    this.stopped = false;
    const interval = 60 / bpm;
    const countInBeats = countInBars * beatsPerBar;
    let tick = 0;
    let nextTime = context.currentTime + 0.1;
    const scheduleClick = (time: number, accent: boolean) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = accent ? 1320 : 880;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.24, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(time);
      oscillator.stop(time + 0.05);
    };
    const schedule = () => {
      if (this.stopped || !this.context) return;
      while (nextTime < context.currentTime + 0.1) {
        const countIn = tick < countInBeats;
        if (!countIn && !this.startedAt) this.startedAt = Date.now();
        const beat = countIn ? (tick % beatsPerBar) + 1 : ((tick - countInBeats) % beatsPerBar) + 1;
        const bar = countIn ? 0 : Math.floor((tick - countInBeats) / beatsPerBar) + 1;
        const strokeIndex = countIn ? tick : tick - countInBeats;
        const stroke = pattern[strokeIndex % pattern.length] ?? 'D';
        scheduleClick(nextTime, beat === 1 || stroke === 'x');
        this.onBeat({ bar, beat, countIn, stroke });
        tick++;
        nextTime += interval;
      }
    };
    schedule();
    this.timer = window.setInterval(schedule, 25);
  }

  stop(): void {
    this.stopped = true;
    window.clearInterval(this.timer);
    this.timer = 0;
    const context = this.context;
    this.context = null;
    if (context && context.state !== 'closed') void context.close();
  }
}
