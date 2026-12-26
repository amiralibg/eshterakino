export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const SPARKS = ['#ffe2a1', '#fff9e8', 'var(--color-accent)', '#ffbd58']

/** A handful of sparks from a point on screen. Decorative, and gone when it ends. */
export function burst(x: number, y: number, count = 14) {
  if (reducedMotion()) return
  // A modal dialog sits in the top layer, so sparks fired from one must live inside it.
  const host = document.querySelector('dialog[open]') ?? document.body
  for (let i = 0; i < count; i++) {
    const spark = document.createElement('i')
    spark.setAttribute('aria-hidden', 'true')
    const size = 4 + Math.random() * 6
    spark.style.cssText = `position:fixed;z-index:70;pointer-events:none;left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;background:${SPARKS[i % SPARKS.length]};clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%)`
    host.append(spark)
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5
    const reach = 46 + Math.random() * 62
    const dx = Math.cos(angle) * reach
    const dy = Math.sin(angle) * reach
    spark
      .animate(
        [
          { transform: 'scale(.4)', opacity: 1 },
          { transform: `translate(${dx}px,${dy}px) rotate(120deg) scale(1.5)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${dx * 1.15}px,${dy * 1.15 + 34}px) rotate(200deg) scale(0)`, opacity: 0 },
        ],
        { duration: 620 + Math.random() * 260, easing: 'cubic-bezier(.16,.8,.3,1)' },
      )
      .finished.catch(() => {})
      .then(() => spark.remove())
  }
}
