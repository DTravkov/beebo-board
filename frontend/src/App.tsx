import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import CreatePage from "./routes/CreatePage";
import HomePage from "./routes/HomePage";
import RoomPage from "./routes/RoomPage";

function AuthenticatedRoom() {
  const { accessToken } = useAuth();
  const location = useLocation();

  if (!accessToken) {
    return <Navigate to="/create" replace state={{ from: location }} />;
  }
  return <RoomPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/create" element={<CreatePage />} />
        <Route path="/r/:roomId" element={<AuthenticatedRoom />} />
        <Route path="*" element={<HomePage />} />
      </Routes>
    </AuthProvider>
  );
}
