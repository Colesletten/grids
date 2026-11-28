import { createRoot } from 'react-dom/client';
import './fonts.css';
import './styles.css';
import { Component, type ReactNode } from 'react';
import App from './App';

/* If anything fails while drawing, show a way out instead of a blank page.
   Starting again clears where you were, never your scores. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  restart = () => {
    try {
      ['canon.page', 'canon.where', 'canon.drafts'].forEach((k) => localStorage.removeItem(k));
    } catch {}
    location.replace(location.pathname);
  };
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page black guard">
        <p className="h">The workbook hit a problem opening this page.</p>
        <p className="s">Your scores are safe. Start again from the contents to carry on.</p>
        <button className="btn b invert" onClick={this.restart}>
          Open the contents
        </button>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <Guard>
    <App />
  </Guard>,
);
