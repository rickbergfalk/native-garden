// What a phone changes. The same condition is in index.html and guide.css (a media query cannot read it from here).
export const PHONE = '(max-width: 900px), (max-height: 500px) and (pointer: coarse)';
const matches = (query) => typeof matchMedia === 'function' && matchMedia(query).matches;
export const isPhone = () => matches(PHONE);
// Words for a finger or for a mouse.
export const touch = matches('(pointer: coarse)');
export const Click = touch ? 'Tap' : 'Click', click = Click.toLowerCase();
export const zoomWord = touch ? 'pinch' : 'scroll';
