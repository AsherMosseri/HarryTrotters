import './dialog4.css';
import { useEscape } from '../util.js';
import { CloseIcon, Overlay } from './common.jsx';

// 4.0's small forms (Add a part, New message, New channel): the fields on a
// white card, and the one button that saves it full width at the bottom, over
// the keyboard. The button is light gray until it can be used, then solid blue.
// cancel: a Cancel button beside it, for longer forms.
export default function Dialog4({ title, onClose, onSubmit, go, ready = true, children, className = '', extra = null, cancel = false }) {
  useEscape(onClose);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <form
          className={`dialog d4 ${className}`}
          role="dialog"
          aria-label={title}
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) onSubmit();
          }}
        >
          <div className="panel-head">
            <h2>{title}</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {children}
          <div className="d4-foot">
            {extra}
            <div className="d4-foot-row">
              {cancel && (
                <button type="button" className="btn d4-cancel" onClick={onClose}>
                  Cancel
                </button>
              )}
              <button className="btn primary d4-go" disabled={!ready}>
                {go}
              </button>
            </div>
          </div>
        </form>
      </div>
    </Overlay>
  );
}

export const Field4 = ({ label, id, children }) => (
  <div className="d4-field">
    <label className="field-label" htmlFor={id}>
      {label}
    </label>
    {children}
  </div>
);
