import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { buzz } from '../store';
import { Fit, Task, shuffle, useCountdown, useDraft, useStage } from '../Stage';

export type SortItem = { node: ReactNode; bin: number; note: string };

const CLOCK = [null, 4.5, 2.6]; // seconds per card, by tier

/* Sifting: one card at a time, sent to the side where it belongs. */
export function Sort({
  items,
  bins,
  instruction,
  r = 1.4,
}: {
  items: SortItem[];
  bins: string[];
  instruction: string;
  r?: number;
}) {
  const { finish, done, d } = useStage();
  const [st, setSt] = useDraft('sort', () => ({
    i: 0,
    right: 0,
    order: d ? shuffle(items.map((_, k) => k)) : items.map((_, k) => k),
    missed: [] as number[],
  }));
  const [fb, setFb] = useState<{ ok: boolean; text: string } | null>(null);
  const [dir, setDir] = useState(0);
  const cur = st.i < items.length ? items[st.order[st.i]] : null;

  const send = (b: number) => {
    if (!cur || done) return;
    const ok = cur.bin === b;
    buzz(ok ? 10 : [30, 40, 30]);
    setFb({
      ok,
      text: `${b < 0 ? 'Time.' : ok ? 'Yes.' : `No: ${bins[cur.bin].toLowerCase()}.`} ${cur.note}`,
    });
    setDir(b < 0 ? 0 : b - (bins.length - 1) / 2);
    const next = {
      ...st,
      i: st.i + 1,
      right: st.right + (ok ? 1 : 0),
      missed: ok ? st.missed : [...st.missed, st.order[st.i]],
    };
    setSt(next);
    if (next.i === items.length) {
      window.setTimeout(
        () =>
          finish(
            Math.round((100 * next.right) / items.length),
            undefined,
            next.missed.map((k) => ({
              node: items[k].node,
              r,
              text: `${bins[items[k].bin]}. ${items[k].note}`,
            })),
          ),
        500,
      );
    }
  };
  const time = useCountdown(cur && !done ? CLOCK[d] : null, st.i, () => send(-1));

  const foot = (
    <div className="sort-foot">
      <p className={`s sort-fb ${fb && !fb.ok ? 'no' : ''}`} key={st.i}>
        {fb ? fb.text : <span className="m hint">{d ? 'Decide before the line runs out.' : 'Decide quickly. The first judgment is usually the trained one.'}</span>}
      </p>
      <div className="bins" style={{ gridTemplateColumns: `repeat(${bins.length}, 1fr)` }}>
        {bins.map((b, k) => (
          <button key={b} className="btn b primary" onClick={() => send(k)}>
            {b}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <Task
      instruction={instruction}
      count={`${Math.min(st.i + 1, items.length)} / ${items.length}`}
      foot={foot}
      time={time}
      collapse
    >
      <AnimatePresence custom={dir} initial={false}>
        {cur && (
          <motion.div
            key={st.i}
            className="sort-card"
            custom={dir}
            variants={{
              in: { opacity: 0, scale: 0.94 },
              on: { opacity: 1, scale: 1, transition: { duration: 0.3, delay: 0.08 } },
              out: (dd: number) => ({
                x: `${dd * 130}%`,
                y: dd === 0 ? '30%' : 0,
                opacity: 0,
                transition: { duration: 0.36, ease: [0.5, 0, 0.8, 0.4] as const },
              }),
            }}
            initial="in"
            animate="on"
            exit="out"
          >
            <Fit r={r} className="card">
              {cur.node}
            </Fit>
          </motion.div>
        )}
      </AnimatePresence>
    </Task>
  );
}
