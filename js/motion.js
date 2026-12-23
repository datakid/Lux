import { store } from './store.js';

export const EASE = {
  out:'cubic-bezier(.2,.9,.25,1)',
  in:'cubic-bezier(.4,0,.8,.4)'
};

const supportsLinear = !!window.CSS?.supports?.('transition-timing-function', 'linear(0, 1)');

function spring(frequency, damping){
  const decay = frequency * damping;
  const wave = frequency * Math.sqrt(1 - damping * damping);
  const seconds = 6.2 / decay;
  const duration = Math.round(seconds * 1000);
  if(!supportsLinear) return { duration, easing:EASE.out };
  const steps = 36;
  const points = [];
  for(let i = 0; i <= steps; i++){
    const t = (i / steps) * seconds;
    const value = 1 - Math.exp(-decay * t) * (Math.cos(wave * t) + (decay / wave) * Math.sin(wave * t));
    points.push(i === steps ? '1' : value.toFixed(4));
  }
  return { duration, easing:`linear(${points.join(',')})` };
}

export const SPRING = {
  snappy: spring(27, .9),
  standard: spring(21, .86)
};

export const reduced = () => store.effectiveReduceMotion();

const running = new WeakMap();

export function halt(el){
  const set = running.get(el);
  if(!set) return;
  running.delete(el);
  set.forEach(animation => animation.cancel());
}

export function play(el, keyframes, options){
  if(reduced() || !el.animate) return Promise.resolve(true);
  const animation = el.animate(keyframes, options);
  if(!running.has(el)) running.set(el, new Set());
  running.get(el).add(animation);
  const settle = finished => {
    if(options.fill !== 'forwards') running.get(el)?.delete(animation);
    return finished;
  };
  return animation.finished.then(() => settle(true), () => settle(false));
}
