import React, { Component, useEffect, useRef, useState } from 'react';
import './ui-feedback.css';

export function Toast({ message }) {
  const [visible, setVisible] = useState('');
  useEffect(() => {
    setVisible(message || '');
    if (!message) return undefined;
    const timeout = setTimeout(() => setVisible(''), 6500);
    return () => clearTimeout(timeout);
  }, [message]);
  return <aside className={visible ? 'rf-toast' : ''} role="status" aria-live="polite" aria-atomic="true">{visible}</aside>;
}

export function ConfirmDialog({ title, description, confirmLabel, busy, onCancel, onConfirm }) {
  const modal = useRef(null);
  const dismiss = useRef(null);
  useEffect(() => {
    const node = modal.current;
    const opener = document.activeElement;
    if (!node.open) node.showModal();
    dismiss.current?.focus();
    return () => {
      if (node.open) node.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return <dialog ref={modal} className="rf-dialog" aria-labelledby="rf-confirm-title" aria-describedby="rf-confirm-description"
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <div className="rf-dialog__body">
      <h2 id="rf-confirm-title">{title}</h2>
      <p id="rf-confirm-description">{description}</p>
      <div className="rf-dialog__actions">
        <button ref={dismiss} type="button" className="action" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="rf-danger" onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
      </div>
    </div>
  </dialog>;
}

export class RecipeErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="rf-boundary" aria-labelledby="rf-recovery">
      <h1 id="rf-recovery">Recipe Finder could not display this page</h1>
      <p role="alert">Your saved recipes have not changed. Try this screen again or return to search.</p>
      <div className="rf-dialog__actions">
        <button type="button" className="action" onClick={() => this.setState({ failed: false })}>Try this page again</button>
        <a href="#/">Back to search</a>
      </div>
    </section>;
  }
}
