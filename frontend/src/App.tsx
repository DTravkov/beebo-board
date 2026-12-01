import { Route, Routes } from "react-router-dom";
import HomePage from "./routes/HomePage";
import RoomPage from "./routes/RoomPage";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/r/:roomId" element={<RoomPage />} />
      <Route path="*" element={<HomePage />} />
    </Routes>
  );
}
