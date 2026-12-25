import { useEffect, useRef, useState, type ReactNode } from "react";

/** Fades and lifts its children in when they scroll into view. */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`reveal ${shown ? "in" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

/** Types the text out, letter by letter, then loops. */
export function Typer({ lines }: { lines: string[] }) {
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  useEffect(() => {
    const full = lines[i];
    const t = setTimeout(() => {
      if (n < full.length) setN(n + 1);
      else { setN(0); setI((i + 1) % lines.length); }
    }, n < full.length ? 70 : 1800);
    return () => clearTimeout(t);
  }, [n, i, lines]);
  return <span className="typer">{lines[i].slice(0, n)}<span className="caret" /></span>;
}

/** Tilts a card towards the mouse. */
export function Tilt({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.MouseEvent) => {
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(700px) rotateY(${x * 4}deg) rotateX(${-y * 4}deg) translateY(-3px)`;
  };
  const leave = () => { ref.current!.style.transform = ""; };
  return <div ref={ref} className={`tilt ${className}`} onMouseMove={move} onMouseLeave={leave}>{children}</div>;
}

/** A burst of confetti in the logo's colours. */
export function Confetti() {
  const pieces = Array.from({ length: 70 }, (_, i) => i);
  const colors = ["#1FA57E", "#F58A1F", "#F7C21B", "#EE5A1C", "#0E1316"];
  return (
    <div className="confetti" aria-hidden>
      {pieces.map((i) => (
        <i key={i} style={{
          left: `${Math.random() * 100}%`, background: colors[i % colors.length],
          animationDelay: `${Math.random() * 0.6}s`, animationDuration: `${2.2 + Math.random() * 1.6}s`,
          transform: `rotate(${Math.random() * 360}deg)`, width: `${6 + Math.random() * 8}px`, height: `${10 + Math.random() * 10}px`,
        }} />
      ))}
    </div>
  );
}
