import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { reloadOnceForNewVersion } from './data/store.js';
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
import { installGameHold } from './gameHold.js';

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
installGameHold();

window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnceForNewVersion()) e.preventDefault();
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <UpdateGate>
      <App />
    </UpdateGate>
    {/* Confirm, alert, and prompt pop-ups (Dialogs.jsx), from anywhere in the app. */}
    <DialogHost />
  </StrictMode>,
);
