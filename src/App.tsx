import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { PLATES, byId, indexOf, num } from './plates';
import {
  PASS,
  TIERS,
  exportCode,
  getQueue,
  getWhere,
  importCode,
  mastered,
  onSaved,
  pickReview,
  record,
  resetAll,
  setQueue,
  setWhere,
  startTier,
  toggleGrid,
  useStore,
  type Rec,
} from './store';
import { Fit, StageCtx, type Miss } from './Stage';
import { EXERCISES } from './ex';

/* ---------- routing: the hash is the page ---------- */

type Route = { name: 'contents' | 'plate' | 'canon'; id?: string; key: string; depth: number };

function parse(hash: string): Route {
  const a = hash.replace(/^#\/?/, '');
  if (byId(a)) return { name: 'plate', id: a, key: a, depth: indexOf(a) + 1 };
  if (a === 'record') return { name: 'canon', key: 'record', depth: 99 };
  return { name: 'contents', key: 'contents', depth: 0 };
}
const subscribeHash = (f: () => void) => {
  window.addEventListener('hashchange', f);
  return () => window.removeEventListener('hashchange', f);
};
export const go = (path: string) => {
  window.location.hash = path;
};

/* On launch, return to the page you left: a plate, the record, or the contents. */
const LAST = 'canon.page';
let launched = false;
function resumeOnLaunch() {
  if (launched) return;
  launched = true;
  if (window.location.hash) return;
  try {
    const last = localStorage.getItem(LAST);
    if (last && (byId(last) || last === 'record')) window.location.replace(`#${last}`);
  } catch {}
}

function useMedia(q: string) {
  return useSyncExternalStore(
    (f) => {
      const m = window.matchMedia(q);
      m.addEventListener('change', f);
      return () => m.removeEventListener('change', f);
    },
    () => window.matchMedia(q).matches,
  );
}

const EASE = [0.7, 0, 0.2, 1] as const;
const OPEN = 'inset(0% 0% 0% 0%)';
const SHUT = 'inset(0% 0% 0% 100%)';

/* A page arrives like a turned leaf: wiped in from the fore-edge. */
const pageV = {
  enter: (d: number) => ({ clipPath: d > 0 ? SHUT : OPEN }),
  center: { clipPath: OPEN, transition: { duration: 0.7, ease: EASE } },
  exit: (d: number) => ({
    clipPath: d > 0 ? OPEN : SHUT,
    transition: { duration: 0.7, ease: EASE },
  }),
};
const innerV = {
  enter: (d: number) => ({ x: d > 0 ? 56 : 0 }),
  center: { x: 0, transition: { duration: 0.7, ease: EASE } },
  exit: { x: 0 },
};

export default function App() {
  resumeOnLaunch();
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash);
  const route = parse(hash);
  const { grid } = useStore();
  const last = useRef({ key: route.key, depth: route.depth, dir: 1 });
  if (last.current.key !== route.key) {
    last.current = {
      key: route.key,
      depth: route.depth,
      dir: route.depth >= last.current.depth ? 1 : -1,
    };
  }
  const dir = last.current.dir;

  useEffect(() => {
    try {
      localStorage.setItem(LAST, route.name === 'contents' ? '' : route.key);
    } catch {}
  }, [route.key, route.name]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'g' && !e.metaKey && !e.ctrlKey && !(e.target instanceof HTMLTextAreaElement))
        toggleGrid();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence initial={false} custom={dir}>
        <motion.main
          key={route.key}
          className={`page ${route.name === 'contents' ? 'black' : ''}`}
          style={{ zIndex: route.depth }}
          custom={dir}
          variants={pageV}
          initial="enter"
          animate="center"
          exit="exit"
        >
          <motion.div className="page-in" custom={dir} variants={innerV}>
            {route.name === 'contents' && <Contents />}
            {route.name === 'plate' && <Plate id={route.id!} />}
            {route.name === 'canon' && <Canon />}
          </motion.div>
        </motion.main>
      </AnimatePresence>
      {grid && <GridOverlay />}
    </MotionConfig>
  );
}

function GridOverlay() {
  return (
    <div className="overlay g" aria-hidden>
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

/* "Saved" appears briefly whenever progress is written. */
function SavedMark() {
  const [n, setN] = useState(0);
  useEffect(() => onSaved(() => setN((x) => x + 1)), []);
  return (
    <span className="saved m" key={n} aria-live="polite">
      {n > 0 ? 'Saved' : ''}
    </span>
  );
}

/* A square that fills a third for each tier cleared; black once mastered. */
function TierMark({ rec }: { rec?: Rec }) {
  const t = rec?.tier ?? 0;
  return (
    <span className={`tmark ${rec ? 'on' : ''}`} aria-label={rec ? `${t} of 3 tiers cleared` : 'not started'}>
      <i className={t >= 3 ? 'full' : ''} style={{ height: `${(t / 3) * 100}%` }} />
    </span>
  );
}

/* ---------- contents ---------- */

function Contents() {
  const { scores, grid } = useStore();
  const done = PLATES.filter((p) => mastered(scores[p.id])).length;
  const started = Object.keys(scores).length;
  const paged = useMedia('(max-width: 599px)');
  const parts = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const where = getWhere();

  const review = () => {
    const q = pickReview(PLATES.map((p) => p.id));
    setQueue(q);
    go(q[0]);
  };
  const resume = () => {
    setQueue([]);
    if (where && byId(where.id)) return go(where.id);
    const next = PLATES.find((p) => !mastered(scores[p.id])) ?? PLATES[0];
    go(next.id);
  };
  const turn = (k: number) => {
    const el = parts.current;
    if (el) el.scrollTo({ left: k * el.clientWidth, behavior: 'smooth' });
  };

  const part = (n: 1 | 2, name: string) => (
    <section className="part">
      <h2 className="b part-label">
        Part {n === 1 ? 'One' : 'Two'}
        <br />
        {name}
      </h2>
      <ol className="list">
        {PLATES.map((p, i) =>
          p.part !== n ? null : (
            <motion.li
              key={p.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 + (i % 18) * 0.015, duration: 0.4 }}
            >
              <button
                className="row b"
                onClick={() => {
                  setQueue([]);
                  go(p.id);
                }}
              >
                <span className="row-n">{num(i)}</span>
                <span className="row-t">{p.title}</span>
                <span className="row-s m">{scores[p.id]?.best ? scores[p.id].best : ''}</span>
                <TierMark rec={scores[p.id]} />
              </button>
            </motion.li>
          ),
        )}
      </ol>
    </section>
  );

  return (
    <div className="contents scroll">
      <div className="spine b" aria-hidden>
        THE VIGNELLI CANON
      </div>
      <header className="masthead">
        <h1 className="b part-label">
          The Vignelli Canon
          <br />A Workbook
        </h1>
        <div className="mast-text">
          <p className="s">
            Thirty plates, one for each chapter of Massimo Vignelli’s book. Each is played in three
            tiers, Study, Practice and Master, and the canon grows stricter with each.
          </p>
          <p className="b mast-count">
            {done} of {PLATES.length} plates mastered
          </p>
          <nav className="mast-nav">
            <button className="btn b invert" onClick={resume}>
              {where && byId(where.id) ? `Continue ${num(indexOf(where.id))}` : started ? 'Continue' : 'Begin'}
            </button>
            <button className="link b" onClick={review}>
              Review five
            </button>
            <button className="link b" onClick={() => go('record')}>
              Your Canon
            </button>
            <button className="link b" onClick={toggleGrid} aria-pressed={grid}>
              {grid ? 'Hide grid' : 'Grid'}
            </button>
          </nav>
        </div>
      </header>
      {paged && (
        <div className="tabs" role="tablist">
          {['The Intangibles', 'The Tangibles'].map((t, k) => (
            <button key={t} role="tab" aria-selected={page === k} className={`b ${page === k ? 'on' : ''}`} onClick={() => turn(k)}>
              {t}
            </button>
          ))}
        </div>
      )}
      <div
        className="parts"
        ref={parts}
        onScroll={(e) => {
          const el = e.currentTarget;
          setPage(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
      >
        {part(1, 'The Intangibles')}
        {part(2, 'The Tangibles')}
      </div>
      <footer className="colophon m">
        An unofficial study companion to <i>The Vignelli Canon</i> by Massimo Vignelli. Principles
        are summarised; every diagram is drawn for this workbook. The square beside each plate fills
        a third for each tier cleared and turns solid when mastered. Progress is saved in this
        browser; carry it to another device from Your Canon.
      </footer>
    </div>
  );
}

/* ---------- plate ---------- */

type Done = { score: number; note?: string; misses: Miss[]; tier: number; next: number };

function Plate({ id }: { id: string }) {
  const p = byId(id)!;
  const i = indexOf(id);
  const wide = useMedia('(min-width: 900px) and (min-aspect-ratio: 1/1)');
  const tall = useMedia('(min-width: 600px) and (min-height: 900px)') && !wide;
  const paged = !wide && !tall; // the phone turns pages; larger sheets show both at once
  const queue = getQueue();
  const qi = queue.indexOf(id);
  const inReview = qi >= 0;
  const [resume] = useState(() => {
    const w = getWhere();
    return w && w.id === id ? w : null;
  });
  const [practising, setPractising] = useState(inReview || !!resume?.practising);
  const [tier, setTier] = useState(() => resume?.tier ?? startTier(id));
  const [run, setRun] = useState(0);
  const [done, setDone] = useState<Done | null>(null);
  const { scores } = useStore();
  const rec = scores[id];
  const Exercise = EXERCISES[id];

  useEffect(() => {
    setWhere({ id, practising, tier });
  }, [id, practising, tier]);

  const nextId = inReview ? queue[qi + 1] : PLATES[i + 1]?.id;
  const nextPlate = () => (nextId ? go(nextId) : go(inReview ? '' : 'record'));
  const play = (t: number) => {
    setTier(t);
    setDone(null);
    setRun((r) => r + 1);
  };
  const finish = (score: number, note?: string, misses: Miss[] = []) => {
    const next = record(id, tier, score);
    setDone({ score, note, misses, tier, next });
  };

  const result = done && <Result done={done} proof={p.proof} play={play} nextPlate={nextPlate} last={!nextId} inReview={inReview} />;

  const back = practising && paged && !inReview;
  const bar = (
    <div className="bar">
      <button className="link b" onClick={() => (back ? setPractising(false) : go(''))}>
        {back ? '← Principle' : '← Contents'}
      </button>
      <SavedMark />
      <Tiers rec={rec} at={practising ? (done ? done.tier : tier) : null} />
    </div>
  );

  const read = (
    <div className="read">
      <div className="read-scroll scroll">
        <div className="read-grid">
          <div className="read-label">
            <h1 className="h">{p.title}</h1>
            <span className="m read-n">
              {inReview ? `Review ${qi + 1} of ${queue.length}` : `${num(i)} of ${PLATES.length}`}
            </span>
          </div>
          <div className="read-text">
            {p.principle.map((t, k) => (
              <p className="s" key={k}>
                {t}
              </p>
            ))}
            <p className="s quote">“{p.quote}”</p>
            {rec && (
              <p className="m read-best">
                {mastered(rec) ? `Mastered · best ${rec.best}` : `${TIERS[Math.min(rec.tier, 2)]} next`} ·{' '}
                {rec.n} {rec.n === 1 ? 'attempt' : 'attempts'}
              </p>
            )}
          </div>
        </div>
      </div>
      {paged && (
        <div className="read-foot">
          <span className="m">{TIERS[tier]}</span>
          <button className="btn b primary" onClick={() => setPractising(true)}>
            Practice
          </button>
        </div>
      )}
    </div>
  );

  const stage = (
    <StageCtx.Provider value={{ finish, done: !!done, result, d: tier, draftKey: `${id}:${tier}` }}>
      <div className="stage">
        <Exercise key={`${run}-${tier}`} />
      </div>
    </StageCtx.Provider>
  );

  const cover = (
    <div className="cover">
      <span className="cover-n b">{num(i)}</span>
      <button className="btn b primary" onClick={() => setPractising(true)}>
        Begin {TIERS[tier]}
      </button>
    </div>
  );

  return (
    <div className={`plate ${wide ? 'wide' : tall ? 'tall' : 'narrow'}`}>
      {bar}
      {!paged ? (
        <div className="spread">
          <div className="left">{read}</div>
          <div className="right">
            <AnimatePresence initial={false}>
              {practising ? (
                <Pane key="stage">{stage}</Pane>
              ) : (
                <motion.div key="cover" className="pane" exit={{ opacity: 1 }}>
                  {cover}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      ) : (
        <div className="single">
          <div className="pane">{read}</div>
          <AnimatePresence initial={false}>{practising && <Pane key="stage">{stage}</Pane>}</AnimatePresence>
        </div>
      )}
    </div>
  );
}

/* Study, Practice, Master: a square for each, filled when cleared; the tier in play is underlined. */
function Tiers({ rec, at }: { rec?: Rec; at: number | null }) {
  const t = rec?.tier ?? 0;
  return (
    <span className="tiers" aria-label={`${t} of 3 tiers cleared`}>
      {TIERS.map((name, k) => (
        <span key={name} className={`tier m ${k < t ? 'won' : ''} ${at === k ? 'at' : ''}`}>
          <i />
          {name}
        </span>
      ))}
    </span>
  );
}

function Result({
  done,
  proof,
  play,
  nextPlate,
  last,
  inReview,
}: {
  done: Done;
  proof: string;
  play: (t: number) => void;
  nextPlate: () => void;
  last: boolean;
  inReview: boolean;
}) {
  const passed = done.score >= PASS;
  const top = done.tier === 2;
  const status = passed
    ? top
      ? 'Mastered'
      : `${TIERS[done.tier]} cleared`
    : done.tier > 0
      ? `Below ${PASS}. Back to ${TIERS[done.next]}`
      : `Below ${PASS}. Study again`;
  const nextLabel = last ? (inReview ? 'Contents' : 'Your Canon') : 'Next plate';

  return (
    <div className="result rise">
      <div className="result-score">
        <span className="d">{done.score}</span>
        <span className="b">{status}</span>
      </div>
      <div className="result-body scroll">
        {done.note && <p className="s">{done.note}</p>}
        {done.misses.length > 0 && (
          <>
            <p className="m result-h">To review</p>
            <ol className="misses">
              {done.misses.map((m, k) => (
                <li key={k} className="rise" style={{ animationDelay: `${0.1 + k * 0.06}s` }}>
                  {m.node && (
                    <span className="miss-thumb">
                      <Fit r={m.r ?? 1}>{m.node}</Fit>
                    </span>
                  )}
                  <span className="s">{m.text}</span>
                </li>
              ))}
            </ol>
          </>
        )}
        {passed && <p className="s proof">{proof}</p>}
      </div>
      <div className="why-btns">
        {passed && !top ? (
          <>
            <button className="btn b plain" onClick={() => play(done.tier)}>
              Again
            </button>
            <button className="btn b primary" onClick={() => play(done.next)}>
              {TIERS[done.next]} →
            </button>
          </>
        ) : passed ? (
          <>
            <button className="btn b plain" onClick={() => play(2)}>
              Again
            </button>
            <button className="btn b primary" onClick={nextPlate}>
              {nextLabel}
            </button>
          </>
        ) : (
          <>
            <button className="btn b plain" onClick={nextPlate}>
              {nextLabel}
            </button>
            <button className="btn b primary" onClick={() => play(done.next)}>
              Retry {TIERS[done.next]}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Pane({ children }: { children: ReactNode }) {
  return (
    <motion.div
      className="pane top"
      initial={{ clipPath: SHUT }}
      animate={{ clipPath: OPEN }}
      exit={{ clipPath: SHUT }}
      transition={{ duration: 0.6, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/* ---------- your canon: the record, set as a poster ---------- */

function Canon() {
  const { scores } = useStore();
  const [panel, setPanel] = useState<'none' | 'export' | 'import' | 'reset'>('none');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const count = PLATES.filter((p) => mastered(scores[p.id])).length;
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const out = useRef<HTMLTextAreaElement>(null);

  const copy = () => {
    const text = exportCode();
    const fallback = () => {
      out.current?.select();
      setMsg('Selected. Copy it with your device’s copy command.');
    };
    try {
      navigator.clipboard.writeText(text).then(() => setMsg('Copied.'), fallback);
    } catch {
      fallback();
    }
  };
  const load = () => {
    try {
      const n = importCode(code);
      setMsg(`Loaded ${n} plates.`);
      setCode('');
      setPanel('none');
    } catch {
      setMsg('That code could not be read. Paste the whole code, starting with CANON-.');
    }
  };

  return (
    <div className="plate canon-page">
      <div className="bar">
        <button className="link b" onClick={() => go('')}>
          ← Contents
        </button>
        <SavedMark />
        <span className="m">Your Canon</span>
      </div>
      <div className="canon-wrap">
        <div className="fit">
          <div className="fit-in poster" style={{ width: 'min(100cqw, 70.7cqh)', height: 'min(100cqh, 141.4cqw)' }}>
            <div className="poster-head">
              <span>The Vignelli Canon</span>
              <span>Workbook record</span>
            </div>
            <div className="poster-fig">
              <span className="poster-num">{count}</span>
              <span className="poster-cap">
                of {PLATES.length} plates
                <br />
                mastered
                <br />
                {date}
              </span>
            </div>
            <div className="poster-grid">
              {PLATES.map((p, i) => {
                const t = scores[p.id]?.tier ?? 0;
                return (
                  <button key={p.id} className="cell" onClick={() => go(p.id)}>
                    <span className="cell-sq">
                      <motion.span
                        className={t >= 3 ? 'fill full' : 'fill'}
                        initial={{ height: 0 }}
                        animate={{ height: `${(t / 3) * 100}%` }}
                        transition={{ delay: 0.5 + i * 0.025, duration: 0.6, ease: EASE }}
                      />
                    </span>
                    <span className="cell-t">
                      <b>{num(i)}</b> <span className="cell-name">{p.title}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="poster-quote">“I love systems and despise happenstance.”</p>
          </div>
        </div>
      </div>
      <div className="canon-foot">
        {panel === 'export' && (
          <div className="panel rise">
            <p className="m">This code holds your whole record. Paste it into Your Canon on another device.</p>
            <textarea ref={out} id="export-code" className="code" readOnly value={exportCode()} rows={3} onFocus={(e) => e.currentTarget.select()} />
          </div>
        )}
        {panel === 'import' && (
          <div className="panel rise">
            <p className="m">Paste a record code. It replaces the record in this browser.</p>
            <textarea id="import-code" className="code" value={code} rows={3} placeholder="CANON-…" onChange={(e) => setCode(e.target.value)} />
          </div>
        )}
        {panel === 'reset' && (
          <div className="panel rise">
            <p className="m">Erase every score in this browser? This cannot be undone.</p>
          </div>
        )}
        {msg && <p className="m canon-msg">{msg}</p>}
        <div className="canon-actions">
          {panel === 'none' && (
            <>
              <button className="btn b primary" onClick={() => { setMsg(''); setPanel('export'); }}>
                Export record
              </button>
              <button className="btn b plain" onClick={() => { setMsg(''); setPanel('import'); }}>
                Import
              </button>
              <button className="link b" onClick={() => { setMsg(''); setPanel('reset'); }}>
                Reset
              </button>
            </>
          )}
          {panel === 'export' && (
            <>
              <button className="btn b plain" onClick={() => setPanel('none')}>Done</button>
              <button className="btn b primary" onClick={copy}>Copy code</button>
            </>
          )}
          {panel === 'import' && (
            <>
              <button className="btn b plain" onClick={() => setPanel('none')}>Cancel</button>
              <button className="btn b primary" onClick={load} disabled={!code.trim()}>Load record</button>
            </>
          )}
          {panel === 'reset' && (
            <>
              <button className="btn b plain" onClick={() => setPanel('none')}>Keep</button>
              <button className="btn b primary" onClick={() => { resetAll(); setPanel('none'); setMsg('Record erased.'); }}>Erase</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
