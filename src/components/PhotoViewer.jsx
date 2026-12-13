import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { fullTime, useEscape } from '../util.js';
import { Overlay } from './common.jsx';
import { confirmDialog } from './Dialogs.jsx';

// Full-screen photo viewer for task and chat photos. onDelete is optional.
export default function PhotoViewer({ photos, index, onIndex, onClose, onDelete }) {
  const photo = photos[index];
  // Escape closes the viewer only (the app's Escape stack), and not while
  // "Delete this photo?" is up over it: that closes first.
  const isTop = useEscape(onClose);
  useEffect(() => {
    const onKey = (e) => {
      if (!isTop()) return; // a dialog is over the viewer
      if (e.key === 'ArrowRight') onIndex((index + 1) % photos.length);
      else if (e.key === 'ArrowLeft') onIndex((index - 1 + photos.length) % photos.length);
      else return;
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [index, photos.length, onIndex, isTop]);
  if (!photo) return null;
  // Portal to <body> so the panel's slide-in transform can't shrink the overlay.
  return createPortal(
    <Overlay>
      <div className="photo-viewer" onClick={onClose}>
        <img src={photo.url} alt="" onClick={(e) => e.stopPropagation()} />
        <div className="photo-bar" onClick={(e) => e.stopPropagation()}>
          <span className="grow">
            {photo.by?.split(' ')[0]} · {fullTime(photo.at)}
            {photos.length > 1 && ` · ${index + 1} of ${photos.length}`}
          </span>
          {photos.length > 1 && (
            <>
              <button
                className="btn ghost"
                onClick={() => onIndex((index - 1 + photos.length) % photos.length)}
                aria-label="Previous photo"
              >
                ‹
              </button>
              <button className="btn ghost" onClick={() => onIndex((index + 1) % photos.length)} aria-label="Next photo">
                ›
              </button>
            </>
          )}
          <a className="btn ghost" href={photo.url} target="_blank" rel="noreferrer">
            Full size
          </a>
          {onDelete && (
            <button
              className="btn ghost danger-text"
              onClick={async () =>
                (await confirmDialog({ title: 'Delete this photo?', body: 'This can’t be undone.', okLabel: 'Delete', danger: true })) &&
                onDelete(photo)
              }
            >
              Delete
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Overlay>,
    document.body,
  );
}
