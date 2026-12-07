import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { AuthGuard } from "./components/AuthGuard";
import { AuthCallbackPage } from "./pages/AuthCallbackPage";
import { RoleGuard } from "./components/RoleGuard";

const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((module) => ({
    default: module.DashboardPage,
  })),
);
const VideoListPage = lazy(() =>
  import("./pages/VideoListPage").then((module) => ({
    default: module.VideoListPage,
  })),
);
const UploadVideoPage = lazy(() =>
  import("./pages/UploadVideoPage").then((module) => ({
    default: module.UploadVideoPage,
  })),
);
const VideoDetailPage = lazy(() =>
  import("./pages/VideoDetailPage").then((module) => ({
    default: module.VideoDetailPage,
  })),
);

export default function App() {
  return (
    <Suspense fallback={<main role="status">Cargando...</main>}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<Navigate to="/login" replace />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route
          path="/dashboard"
          element={
            <AuthGuard>
              <DashboardPage />
            </AuthGuard>
          }
        />
        <Route
          path="/upload-video"
          element={
            <AuthGuard>
              <RoleGuard allow="Docente">
                <UploadVideoPage />
              </RoleGuard>
            </AuthGuard>
          }
        />
        <Route
          path="/manage-videos"
          element={
            <AuthGuard>
              <VideoListPage />
            </AuthGuard>
          }
        />
        <Route
          path="/videos/:id"
          element={
            <AuthGuard>
              <VideoDetailPage />
            </AuthGuard>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
