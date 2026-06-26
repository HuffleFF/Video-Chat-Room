import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import { isWebRTCSupported } from './lib/webrtc-support';
import { RoomScreen } from './pages/RoomScreen';
import { StartScreen } from './pages/StartScreen';
import { UnsupportedScreen } from './pages/UnsupportedScreen';

/** Корневой компонент: feature-detect WebRTC, затем роутинг. */
export function App() {
  // Нет поддержки WebRTC → дальше идти нет смысла, показываем заглушку.
  if (!isWebRTCSupported()) {
    return <UnsupportedScreen />;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<StartScreen />} />
        <Route path="/room/:roomId" element={<RoomScreen />} />
        {/* Неизвестные пути → на старт. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
