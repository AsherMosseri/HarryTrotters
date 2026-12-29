import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import UpdateGate from './components/UpdateGate.jsx';
import { DialogHost } from './components/Dialogs.jsx';
import './styles.css';
import './shell.css';
import './components/shell/sheets4.css';
import './components/winter/winter-assets.css';
import './components/winter/winter.css';
import { installEmojiKeyFix } from './emojiKeyFix.js';
import { installKeyboardFit, installNoPageZoom, installNoSideways } from './keyboard.js';
import { installAnim } from './motion.js';
import { registerOffline } from './offline.js';
import { installStatusBand } from './statusBand.js';
import { installChipScroll } from './chipScroll.js';
import { installOpenAtTop } from './openAtTop.js';
import { installNoAutofill } from './autofill.js';

// The stylesheet doesn't hold up the loading screen (vite.config.js lateCss),
// so wait for it here: nothing of the app is drawn without its styles. (If it
// won't come, index.html gets a fresh page or says so.)
const css = document.querySelector('link[data-app-css]');
const styled = !css || css.media !== 'print' ? Promise.resolve() : new Promise((ok) => css.addEventListener('load', ok, { once: true }));

styled.then(() => {
  if (window.splash) window.splash.running = true;
  installEmojiKeyFix();
  installKeyboardFit();
  installNoPageZoom();
  installNoSideways();
  installAnim();
  registerOffline();
  installStatusBand();
  installChipScroll();
  installOpenAtTop();
  installNoAutofill();

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <UpdateGate>
        <App />
      </UpdateGate>
      {/* Confirm, alert, and prompt pop-ups (Dialogs.jsx), from anywhere in the app. */}
      <DialogHost />
    </StrictMode>,
  );
});
