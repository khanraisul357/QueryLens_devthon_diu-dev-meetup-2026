import { Component } from 'react';
import { clearSavedSql } from '../utils/storage.js';

/** Last line of defence: a rendering fault never leaves a blank screen. */
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  reset = () => {
    clearSavedSql();
    window.location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="errbox" role="alert">
        <strong>QueryLens could not draw this step.</strong>
        <p>Reload with the first example to continue.</p>
        <button type="button" onClick={this.reset}>
          Reload
        </button>
      </div>
    );
  }
}
