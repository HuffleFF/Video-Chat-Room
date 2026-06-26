import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import { RoomScreen } from './pages/RoomScreen';
import { StartScreen } from './pages/StartScreen';

/** Корневой компонент: роутинг между стартовым экраном и комнатой. */
export function App() {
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
