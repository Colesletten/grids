import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { buzz } from '../store';
import { Btn, Fit, Task, Why, plain, shuffle, useCountdown, useDraft, useStage, type Miss } from '../Stage';

export type Opt = { node?: ReactNode; text?: string; ok?: boolean; r?: number };
export type Round = { brief: ReactNode; options: Opt[]; why: string; cols?: number; r?: number };

const CLOCK = [null, 12, 7]; // seconds per round, by tier

/* Judgment: several answers to one problem, one of them appropriate.
   Practice shuffles the rounds and starts a clock; Master shortens it. */
export function Choose({ rounds }: { rounds: Round[] }) {
  const { finish, done, d } = useStage();
  const [st, setSt] = useDraft('choose', () => ({
    i: 0,
    right: 0,
    order: d ? shuffle(rounds.map((_, k) => k)) : rounds.map((_, k) => k),
    missed: [] as number[],
  }));
  const [pick, setPick] = useState<number | null>(null); // -1: the clock ran out
  const ri = st.order[st.i] ?? 0;
  const round = rounds[ri];
  const opts = useMemo(() => shuffle(round.options.map((_, k) => k)), [ri]); // eslint-disable-line
  const isText = round.options.some((o) => o.text);
  const cols = round.cols ?? (isText ? 1 : round.options.length === 4 ? 2 : round.options.length);
  const last = st.i === rounds.length - 1;

  const choose = (k: number) => {
    if (pick !== null || done) return;
    setPick(k);
    const ok = k >= 0 && !!round.options[k].ok;
    buzz(ok ? 12 : [30, 40, 30]);
    setSt({ ...st, right: st.right + (ok ? 1 : 0), missed: ok ? st.missed : [...st.missed, ri] });
  };
  const time = useCountdown(pick === null && !done ? CLOCK[d] : null, st.i, () => choose(-1));

  const next = () => {
    if (!last) {
      setSt({ ...st, i: st.i + 1 });
      setPick(null);
      return;
    }
    const misses: Miss[] = st.missed.map((k) => {
      const r = rounds[k];
      const ok = r.options.find((o) => o.ok)!;
      return {
        node: ok.node,
        r: ok.r ?? r.r ?? 1,
        text: `${plain(r.brief)} ${ok.text ? `${ok.text} ` : ''}${r.why}`.trim(),
      };
    });
    finish(Math.round((100 * st.right) / rounds.length), undefined, misses);
  };

  const ok = pick !== null && pick >= 0 && round.options[pick].ok;
  const foot =
    pick === null ? (
      <p className="m hint">{d ? 'Tap your choice before the line runs out.' : 'Tap your choice.'}</p>
    ) : (
      <Why text={(pick < 0 ? 'Time. ' : ok ? 'Yes. ' : 'No. ') + round.why} tone={ok ? undefined : 'no'}>
        <Btn onClick={next}>{last ? 'Finish' : 'Next'}</Btn>
      </Why>
    );

  return (
    <Task instruction={round.brief} count={`${st.i + 1} / ${rounds.length}`} foot={foot} time={time}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={st.i}
          className={`opts ${isText ? 'text' : ''} ${!isText && !round.cols && round.options.length === 3 ? 'n3' : ''}`}
          style={{ '--n': cols } as CSSProperties}
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -30 }}
          transition={{ duration: 0.28, ease: [0.3, 0, 0.2, 1] }}
        >
          {opts.map((k) => {
            const o = round.options[k];
            const state = pick === null ? '' : o.ok ? 'right' : k === pick ? 'wrong' : 'dim';
            return (
              <button
                key={k}
                className={`opt ${state}`}
                onClick={() => choose(k)}
                disabled={pick !== null || done}
              >
                {o.text ? <span className="b">{o.text}</span> : <Fit r={o.r ?? round.r ?? 1}>{o.node}</Fit>}
              </button>
            );
          })}
        </motion.div>
      </AnimatePresence>
    </Task>
  );
}
