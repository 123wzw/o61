import { Routes, Route } from 'react-router-dom';
import { DocumentListPage } from '@/pages/DocumentListPage';
import { EditorPage } from '@/pages/EditorPage';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { ToastContainer } from '@/components/ToastContainer';
import { ProtectedRoute } from '@/components/ProtectedRoute';

function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/" element={
          <ProtectedRoute>
            <DocumentListPage />
          </ProtectedRoute>
        } />
        <Route path="/editor/:docId" element={
          <ProtectedRoute>
            <EditorPage />
          </ProtectedRoute>
        } />
        <Route path="/editor/:docId/versions" element={
          <ProtectedRoute>
            <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center">
              <p>历史版本页面开发中...</p>
            </div>
          </ProtectedRoute>
        } />
      </Routes>
      <ToastContainer />
    </>
  );
}

export default App;
