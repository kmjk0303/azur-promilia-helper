import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { MapOverlayApp } from './components/MapOverlayApp';
import './styles.css';

const params = new URLSearchParams(window.location.search);
const isMapOverlay = params.get('view') === 'map-overlay';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{isMapOverlay ? <MapOverlayApp /> : <App />}</React.StrictMode>
);
