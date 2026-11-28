import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { getDraft, setDraft } from './store';

/* The stage is the right-hand page: every exercise is set inside it.
   d is the tier being played: 0 Study, 1 Practice, 2 Master. */

export type Miss = { node?: ReactNode; r?: number; text: string };

export type StageApi = {
  finish: (score: number, note?: string, misses?: Miss[]) => void;
  done: boolean;
  result: ReactNode;
  d: number;
  draftKey: string;
};

export const StageCtx = createContext<StageApi>({
  finish() {},
  done: false,
  result: null,
  d: 0,
  draftKey: 'none',
});
export const useStage = () => useContext(StageCtx);

/* State that survives leaving the app mid-plate. Values must be plain data. */
export function useDraft<T>(name: string, init: T | (() => T)) {
  const { draftKey } = useStage();
  const key = `${draftKey}:${name}`;
  const [v, setV] = useState<T>(() => {
    const saved = getDraft<T>(key);
    return saved !== undefined ? saved : typeof init === 'function' ? (init as () => T)() : init;
  });
  const set = (next: T) => {
    setV(next);
    setDraft(key, next);
  };
  return [v, set] as const;
}

/* A countdown for the timed tiers. Calls onEnd once when it runs out. */
export function useCountdown(seconds: number | null, runKey: unknown, onEnd: () => void) {
  const [left, setLeft] = useState(1);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (!seconds) return;
    const t0 = performance.now();
    let raf = 0;
    let fired = false;
    const tick = () => {
      const f = Math.max(0, 1 - (performance.now() - t0) / (seconds * 1000));
      setLeft(f);
      if (f === 0 && !fired) {
        fired = true;
        end.current();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seconds, runKey]);
  return seconds ? left : null;
}

export function Task({
  instruction,
  count,
  children,
  foot,
  time,
  collapse,
}: {
  instruction: ReactNode;
  count?: string;
  children: ReactNode;
  foot?: ReactNode;
  time?: number | null; // fraction of the clock left, when timed
  collapse?: boolean; // hide the canvas once finished
}) {
  const { done, result } = useStage();
  return (
    <div className={`task ${done ? 'is-done' : ''} ${done && collapse ? 'collapse' : ''}`}>
      <div className="task-inst">
        <span className="h">{instruction}</span>
        {count && <span className="count m">{count}</span>}
      </div>
      <div className="clock" aria-hidden>
        {time != null && !done && (
          <i style={{ transform: `scaleX(${time})` }} className={time < 0.25 ? 'late' : ''} />
        )}
      </div>
      <div className="task-canvas">{children}</div>
      <div className="task-foot">{done ? result : foot}</div>
    </div>
  );
}

export function Btn({
  children,
  onClick,
  kind = 'primary',
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  kind?: 'primary' | 'plain';
  disabled?: boolean;
}) {
  return (
    <button className={`btn b ${kind}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

/* Footer: a line of explanation hanging from the rule, actions beside it. */
export function Why({ text, children, tone }: { text?: ReactNode; children?: ReactNode; tone?: 'no' }) {
  return (
    <div className="why rise">
      <p className={`s ${tone === 'no' ? 'no' : ''}`}>{text}</p>
      <div className="why-btns">{children}</div>
    </div>
  );
}

/* A box of fixed proportion, as large as its cell allows.
   Everything inside is measured in cqw, so specimens scale as one. */
export function Fit({
  r,
  children,
  className = '',
  style,
}: {
  r: number;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className="fit">
      <div
        className={`fit-in ${className}`}
        style={{
          width: `min(100cqw, ${100 * r}cqh)`,
          height: `min(100cqh, ${100 / r}cqw)`,
          ...style,
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  display,
  targets,
  mark,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  display?: string;
  targets?: [number, number][] | null;
  mark?: number | null; // your setting, kept visible while the answer is shown
  disabled?: boolean;
}) {
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  return (
    <label className={`sl ${disabled ? 'set' : ''}`}>
      <span className="sl-head">
        <span className="m">{label}</span>
        <span className="sl-val m">{display}</span>
      </span>
      <span className="sl-track">
        <span className="sl-in">
          {targets?.map(([lo, hi], i) => (
            <span
              key={i}
              className="sl-target"
              style={{ left: `${pct(lo)}%`, width: `${Math.max(pct(hi) - pct(lo), 1.2)}%` }}
            />
          ))}
          {mark != null && <span className="sl-mark" style={{ left: `${pct(mark)}%` }} />}
        </span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </span>
    </label>
  );
}

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize((s) => (s.w === r.width && s.h === r.height ? s : { w: r.width, h: r.height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export const plain = (n: ReactNode) => (typeof n === 'string' ? n : '');

/* Runs several small exercises as one plate and averages their scores. */
export function Steps({ parts }: { parts: (() => ReactNode)[] }) {
  const parent = useStage();
  const [st, setSt] = useDraft<{ i: number; scores: number[]; misses: string[] }>('steps', {
    i: 0,
    scores: [],
    misses: [],
  });
  const nodes = useRef<Miss[]>([]);
  const i = Math.min(st.i, parts.length - 1);
  const last = i === parts.length - 1;
  const api: StageApi = {
    d: parent.d,
    draftKey: `${parent.draftKey}:s${i}`,
    done: last ? parent.done : false,
    result: last ? parent.result : null,
    finish: (score, note, misses = []) => {
      const scores = [...st.scores];
      scores[i] = score;
      nodes.current.push(...misses);
      if (last) {
        const carried = st.misses
          .filter((t) => !nodes.current.some((m) => m.text === t))
          .map((text) => ({ text }));
        parent.finish(
          Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
          note,
          [...carried, ...nodes.current],
        );
      } else {
        setSt({ i: i + 1, scores, misses: [...st.misses, ...misses.map((m) => m.text)] });
      }
    },
  };
  return (
    <StageCtx.Provider value={api}>
      <div className="steps rise" key={i}>
        {parts[i]()}
      </div>
    </StageCtx.Provider>
  );
}
