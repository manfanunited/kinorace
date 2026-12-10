import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { OnlineApp } from './online/OnlineApp';

if (import.meta.env.MODE === 'online' && /^\/admin\/?$/.test(location.pathname)) {
  document.title = 'Киногонка - админка';
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {import.meta.env.MODE === 'online' ? <OnlineApp /> : <App />}
  </React.StrictMode>,
);
