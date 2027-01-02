// If drawing the Robot page goes wrong, this page says so and the rest of the
// app goes on. Try again or another version starts it over.
import { Component, useState } from 'react';
import { PageTitle } from '../shell/ConnectionPill.jsx';
import { Trouble, dateOf } from './bits.jsx';
import { Upload } from './Upload.jsx';
import { loadViewer } from './load.js';

export class Safe extends Component {
  state = { broke: false, ids: null };
  static getDerivedStateFromError() {
    return { broke: true };
  }
  // Something changed in the list of versions: worth another try.
  static getDerivedStateFromProps({ versions }, s) {
    const ids = versions.map((v) => v.id).join(' ');
    return ids === s.ids ? null : { ids, broke: false };
  }
  componentDidCatch(error) {
    console.error('robot page', error);
    this.props.onBroke();
  }
  render() {
    if (!this.state.broke) return this.props.children;
    return <Broken {...this.props} again={() => this.setState({ broke: false })} />;
  }
}

function Broken({ versions, versionId, onVersion, again, phone, kept, onUpload }) {
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);
  const pick = (id) => (onVersion(id), again());
  return (
    <main className={`content rb${phone ? ' phone' : ''}`}>
      <div className="rb-top">
        <PageTitle>Robot</PageTitle>
      </div>
      <div className="rb-stage">
        {picking ? (
          <div className="rb-msg">
            <h2>Pick a version</h2>
            <ul className="rb-vers">
              {versions.map((v) => (
                <li key={v.id}>
                  <button type="button" className="rb-ver" onClick={() => pick(v.id)}>
                    <b>{v.name}</b>
                    <small>{v.id === versionId ? 'The one that didn’t open' : dateOf(v.at)}</small>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="rb-btn" onClick={() => setAdding(true)}>
              Add a version
            </button>
          </div>
        ) : (
          <Trouble error={{ code: 'unreadable' }} onRetry={again} onVersions={() => setPicking(true)}>
            {kept && <p>{kept}</p>}
          </Trouble>
        )}
      </div>
      {adding && <Upload load={loadViewer} onClose={(added) => (setAdding(false), added === true && pick(''))} onUpload={onUpload} />}
    </main>
  );
}
