import { checkoutConnected } from "../config";

const STEPS = ["Search", "Horizon", checkoutConnected ? "Pay" : "Preview setup", "Analyze", "Report"];

export function Stepper({ current }: { current: number }) {
  return (
    <ol className="stepper" aria-label="Progress">
      {STEPS.map((s, i) => (
        <li key={s} aria-current={i === current ? "step" : undefined} className={i < current ? "done" : undefined}>
          {i + 1}. {s}
        </li>
      ))}
    </ol>
  );
}
