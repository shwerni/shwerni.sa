// styles
import styles from "@/components/clients/home/ai-agent/agent-mascot.module.css";

// a 4-point star centred on (x, y), r its reach
const star = (x: number, y: number, r: number) => {
  const k = r * 0.22;
  return `M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`;
};

// the home section's mascot: a small bot whose head is a chat bubble (شاورني), floating over a
// glowing ring with stars around it. one inline svg, css-only animation (agent-mascot.module.css),
// theme colors only; static for prefers-reduced-motion. decorative (aria-hidden). waveOnce: the arm
// waves once instead of every 3 floats (the home promo)
export const AgentMascot = ({ waveOnce = false }: { waveOnce?: boolean }) => (
  <svg
    viewBox="0 0 100 100"
    className={waveOnce ? `${styles.mascot} ${styles.waveOnce}` : styles.mascot}
    aria-hidden="true"
    focusable="false"
  >
    {/* the stars around it */}
    <path className={`${styles.spark} ${styles.spark1}`} d={star(13, 24, 4.5)} />
    <path className={`${styles.spark} ${styles.spark2}`} d={star(90, 30, 3.5)} />
    <path className={`${styles.spark} ${styles.spark3}`} d={star(88, 78, 2.8)} />

    {/* the glowing ring it floats over */}
    <ellipse className={styles.ring} cx="50" cy="92" rx="24" ry="4.5" />

    <g className={styles.float}>
      <g className={styles.hop}>
        {/* the antenna and its star */}
        <path className={styles.antenna} d="M50 25V15" />
        <g className={styles.antennaStar}>
          <circle className={styles.halo} cx="50" cy="11" r="6" />
          <path className={styles.starFill} d={star(50, 11, 5)} />
        </g>

        {/* the arms (the right one waves) */}
        <rect className={styles.arm} x="10" y="46" width="10" height="16" rx="5" transform="rotate(18 15 48)" />
        <g className={styles.wave}>
          <rect className={styles.arm} x="80" y="46" width="10" height="16" rx="5" transform="rotate(-18 85 48)" />
        </g>

        {/* the head: a chat bubble with its tail, and a shine */}
        <path
          className={styles.head}
          d="M36 24H64A18 18 0 0 1 82 42V54A18 18 0 0 1 64 72H45L32 81L34.5 70.4A18 18 0 0 1 18 54V42A18 18 0 0 1 36 24Z"
        />
        <path className={styles.shine} d="M27 39A11 11 0 0 1 37 29.5" />

        {/* the face screen */}
        <rect className={styles.screen} x="26" y="33" width="48" height="31" rx="12" />
        <g className={styles.glance}>
          <g className={styles.eyes}>
            <g className={styles.blink}>
              <circle className={styles.eye} cx="40" cy="47" r="4.5" />
              <circle className={styles.eye} cx="60" cy="47" r="4.5" />
            </g>
            <circle className={styles.glint} cx="41.7" cy="45.3" r="1.3" />
            <circle className={styles.glint} cx="61.7" cy="45.3" r="1.3" />
          </g>
          {/* happy eyes (^ ^), on hover or tap */}
          <g className={styles.happy}>
            <path d="M35.5 48.5Q40 42 44.5 48.5" />
            <path d="M55.5 48.5Q60 42 64.5 48.5" />
          </g>
        </g>
        <path className={styles.smile} d="M45 55.5Q50 59.5 55 55.5" />
      </g>
    </g>
  </svg>
);
