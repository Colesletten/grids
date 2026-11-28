import { useEffect, useState, type ReactNode } from 'react';
import { buzz } from '../store';
import { Btn, Fit, Slider, Task, Why, plain, useDraft, useStage, type Miss } from '../Stage';

export type DialSlider = {
  key: string;
  label: string;
  min: number;
  max: number;
  init: number;
  step?: number;
  fmt?: (v: number, all: Record<string, number>) => string;
  target?: [number, number][];
};

export type DialRound = {
  brief: ReactNode;
  sliders: DialSlider[];
  render: (v: Record<string, number>, revealed: boolean) => ReactNode;
  why: string;
  r?: number;
  falloff?: number;
};

/* How forgiving the scoring is, by tier: Master leaves little room. */
const TOLERANCE = [1.5, 0.8, 0.42];

function miss(s: DialSlider, v: number) {
  if (!s.target) return 0;
  return Math.min(...s.target.map(([lo, hi]) => (v < lo ? lo - v : v > hi ? v - hi : 0)));
}
function nearest(s: DialSlider, v: number) {
  if (!s.target || miss(s, v) === 0) return v;
  const c = s.target.map(([lo, hi]) => (lo + hi) / 2);
  return c.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
}

/* Measure: a continuous quantity, set by eye, then compared with the canon.
   On a miss the drawing glides from your setting to the right one. */
export function Dial({ rounds }: { rounds: DialRound[] }) {
  const { finish, done, d } = useStage();
  const [st, setSt] = useDraft('dial', { i: 0, scores: [] as number[], missed: [] as number[] });
  const round = rounds[st.i];
  const init = (r: DialRound) => Object.fromEntries(r.sliders.map((s) => [s.key, s.init]));
  const [v, setV] = useState<Record<string, number>>(() => init(round));
  const [shown, setShown] = useState<Record<string, number> | null>(null);
  const set = shown !== null;
  const last = st.i === rounds.length - 1;
  const here = st.scores[st.i] ?? 0;

  const commit = () => {
    const f = (round.falloff ?? 0.2) * TOLERANCE[d];
    const gs = round.sliders
      .filter((s) => s.target)
      .map((s) => Math.max(0, 1 - miss(s, v[s.key]) / (f * (s.max - s.min))));
    const score = gs.reduce((a, b) => a + b, 0) / gs.length;
    buzz(score > 0.95 ? 12 : [30, 40, 30]);
    const scores = [...st.scores];
    scores[st.i] = score;
    setSt({ ...st, scores, missed: score > 0.95 ? st.missed : [...st.missed, st.i] });
    setShown(v);
  };

  /* After a short pause, glide to the canon. */
  useEffect(() => {
    if (!set) return;
    const to = Object.fromEntries(round.sliders.map((s) => [s.key, nearest(s, v[s.key])]));
    if (round.sliders.every((s) => to[s.key] === v[s.key])) return;
    let raf = 0;
    const t0 = performance.now() + 450;
    const ease = (x: number) => 1 - Math.pow(1 - x, 3);
    const tick = () => {
      const x = Math.min(1, Math.max(0, (performance.now() - t0) / 900));
      const k = ease(x);
      setShown(Object.fromEntries(round.sliders.map((s) => [s.key, v[s.key] + (to[s.key] - v[s.key]) * k])));
      if (x < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [set]); // eslint-disable-line

  const next = () => {
    if (!last) {
      setV(init(rounds[st.i + 1]));
      setShown(null);
      setSt({ ...st, i: st.i + 1 });
      return;
    }
    const all = st.scores;
    const misses: Miss[] = st.missed.map((k) => ({ text: `${plain(rounds[k].brief)} ${rounds[k].why}`.trim() }));
    finish(Math.round((100 * all.reduce((a, b) => a + b, 0)) / rounds.length), undefined, misses);
  };

  const now = shown ?? v;
  const foot = (
    <div className="dial-foot">
      {round.sliders.map((s) => (
        <Slider
          key={`${st.i}-${s.key}`}
          label={s.label}
          min={s.min}
          max={s.max}
          step={s.step ?? 1}
          value={now[s.key]}
          display={s.fmt && (set || d < 2) ? s.fmt(now[s.key], now) : ''}
          targets={set ? s.target : null}
          mark={set && miss(s, v[s.key]) > 0 ? v[s.key] : null}
          disabled={set}
          onChange={(x) => setV({ ...v, [s.key]: x })}
        />
      ))}
      {set ? (
        <Why
          text={(here > 0.95 ? 'Yes. ' : here > 0.5 ? 'Close. ' : 'No. ') + round.why}
          tone={here > 0.95 ? undefined : 'no'}
        >
          <Btn onClick={next}>{last ? 'Finish' : 'Next'}</Btn>
        </Why>
      ) : (
        <div className="why">
          <p className="m hint">{d === 2 ? 'No readings at Master. Set it by eye.' : 'Set it by eye, then commit.'}</p>
          <div className="why-btns">
            <Btn onClick={commit}>Set</Btn>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <Task
      instruction={round.brief}
      count={rounds.length > 1 ? `${st.i + 1} / ${rounds.length}` : undefined}
      foot={done ? null : foot}
    >
      <Fit r={round.r ?? 1}>{round.render(now, set)}</Fit>
    </Task>
  );
}
