/** Joint angles for the racket arm. back = wind-up 0..1, through = contact 0..1, swing = progress 0..1. */
export function racketArm({ back, through, swing, high }) {
  if (high) {
    return {
      shoulder: 2.5 * Math.max(back, 1 - swing) + through * 0.5 + 0.3,
      elbow: 1.2 * back * (1 - through), out: 0.25,
      wrist: 1.1 * (1 - Math.max(back, 1 - swing)),
    };
  }
  return {
    shoulder: 0.7 - back * 1.1 + through * 1.0, elbow: 1.0 - through * 0.7 + back * 0.5, out: 0.35 + back * 0.6,
    wrist: 1.1 * (1 - through),
  };
}
