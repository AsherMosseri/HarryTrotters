// A Jackson coin: a little gold coin with a J. The one coin picture: amounts,
// the coins tile, Learn's prizes, the casino's amounts and Icon name="coin"
// all draw this (there used to be a $ line icon, a flat brown J where the
// casino's drawing lost its gradient, and a gray coin emoji too).
// The J is drawn by CSS (styles.css, .jcoin), so copied text and screen
// readers get just the number ("Got 9 back", not "Got 9J back").
// size: in px; null leaves it to CSS (--jc), like the casino's coin marks.
export const Coin = ({ size = 16, className = '' }) => (
  <span className={`jcoin${className ? ` ${className}` : ''}`} style={size == null ? undefined : { '--jc': `${size}px` }} aria-hidden="true" />
);
